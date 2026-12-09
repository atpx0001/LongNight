#include "match.hpp"

#include <algorithm>
#include <limits>

namespace longnight {
namespace {

std::string_view kindName(SupportKind kind) {
    return kind == SupportKind::ammo ? "ammo_crate" : "supply_crate";
}

std::string_view blockReason(SkillError error) {
    switch (error) {
        case SkillError::unavailable: return "offline";
        case SkillError::downed: return "downed";
        case SkillError::invalidTarget: return "invalid_position";
        case SkillError::noHealTarget: return "no_heal_target";
        case SkillError::deployLimit: return "max_active";
        case SkillError::voucherFull: return "voucher_capacity";
        default: return {};
    }
}

Json remainingUses(const std::optional<int>& uses) {
    return uses ? Json(*uses) : Json{};
}

} // namespace

const Match::Player* Match::healTarget(const Player& caster, const FieldHeal& skill) const {
    const Player* best = nullptr;
    double bestDistance = 0;
    for (const auto& member : players_) {
        if (&member == &caster || !member.connected || member.hp == 0 || member.hp >= maxHp(member) ||
            !reaches(caster.position, member.position, skill.range, doorClosed()) || !canSee(caster, member.position)) continue;

        const auto separation = distance(caster.position, member.position);
        if (best != nullptr) {
            const auto memberFraction = static_cast<std::int64_t>(member.hp) * maxHp(*best);
            const auto bestFraction = static_cast<std::int64_t>(best->hp) * maxHp(member);
            if (memberFraction > bestFraction || (memberFraction == bestFraction && separation >= bestDistance)) continue;
        }
        best = &member;
        bestDistance = separation;
    }
    if (best == nullptr && caster.hp > 0 && caster.hp < maxHp(caster)) return &caster;
    return best;
}

bool Match::voucherRoomFor(int amount) const {
    return amount <= config_->teamVoucherCap - teamSupplyVouchers_;
}

SkillError Match::checkSupportEffect(const Player& player, std::string_view skillId, const SkillEffect& effect) const {
    if (!player.connected) return SkillError::unavailable;
    if (player.hp == 0) return SkillError::downed;

    if (const auto* heal = std::get_if<FieldHeal>(&effect)) {
        return healTarget(player, *heal) != nullptr ? SkillError::none : SkillError::noHealTarget;
    }
    if (!district_.openGround(player.position, doorClosed())) return SkillError::invalidTarget;

    if (const auto* field = std::get_if<DeploySlowField>(&effect)) {
        const auto active = std::count_if(fields_.begin(), fields_.end(), [&](const Field& item) {
            return item.ownerId == player.id && item.skillId == skillId && item.expiresAt > elapsedMs_;
        });
        return active >= field->maxActive ? SkillError::deployLimit : SkillError::none;
    }
    if (const auto* crate = std::get_if<DeployCrate>(&effect)) {
        if (crate->kind == SupportKind::supply && !voucherRoomFor(crate->amount)) return SkillError::voucherFull;
        const auto active = std::count_if(supports_.begin(), supports_.end(), [&](const SupportObject& item) {
            return item.ownerId == player.id && item.skillId == skillId && !item.claimedAt && item.expiresAt > elapsedMs_;
        });
        return active >= crate->maxActive ? SkillError::deployLimit : SkillError::none;
    }
    return SkillError::notOwned;
}

SkillError Match::useSkill(std::string_view playerId, const std::string& skillId,
                           const std::string& requestId, Json::Object& response) {
    auto* player = getPlayer(playerId);
    if (ended() || player == nullptr || !player->connected) return SkillError::unavailable;
    if (player->castRequests.find(requestId) != player->castRequests.end()) return SkillError::duplicate;
    if (player->hp == 0) return SkillError::downed;

    const auto& ids = player->definition->activeSkillIds;
    const auto owned = std::find(ids.begin(), ids.end(), skillId);
    if (owned == ids.end()) return SkillError::notOwned;
    auto& usage = player->activeSkillUses[static_cast<std::size_t>(owned - ids.begin())];
    if (usage.usesRemaining == 0) return SkillError::exhausted;
    if (elapsedMs_ < usage.readyAt) return SkillError::cooldown;

    const auto& effect = config_->skills.at(skillId);
    const auto validation = checkSupportEffect(*player, skillId, effect);
    if (validation != SkillError::none) return validation;

    const auto aim = player->position;
    events_.emplace_back(Json::Object{{"type", "skillCast"}, {"playerId", player->id},
                                      {"skillId", skillId}, {"x", aim.x}, {"y", aim.y}});
    if (const auto* heal = std::get_if<FieldHeal>(&effect)) {
        const auto* award = healTarget(*player, *heal);
        auto& recipient = *getPlayer(award->id);
        const auto amount = std::min(heal->amount, maxHp(recipient) - recipient.hp);
        recipient.hp += amount;
        response.emplace("targetPlayerId", recipient.id);
        response.emplace("amount", amount);
        events_.emplace_back(Json::Object{{"type", "skillHealed"}, {"playerId", player->id},
                                          {"skillId", skillId}, {"targetPlayerId", recipient.id}, {"amount", amount}});
    } else if (const auto* field = std::get_if<DeploySlowField>(&effect)) {
        const auto id = "f" + std::to_string(nextSupportId_++);
        fields_.push_back({id, player->id, skillId, aim, field->radius,
                           field->speedMultiplier, elapsedMs_ + field->durationMs});
        response.emplace("fieldId", id);
    } else if (const auto* crate = std::get_if<DeployCrate>(&effect)) {
        const auto id = "s" + std::to_string(nextSupportId_++);
        const auto availableAt = elapsedMs_ + crate->delayMs;
        supports_.push_back({id, player->id, skillId, crate->kind, aim, crate->pickupRange,
                             crate->amount, availableAt, availableAt + crate->durationMs, std::nullopt, {}});
        response.emplace("supportId", id);
    }

    player->castRequests.insert(requestId);
    usage.readyAt = elapsedMs_ + supportTiming(effect)->cooldownMs;
    if (usage.usesRemaining) --*usage.usesRemaining;
    response.emplace("playerId", player->id);
    response.emplace("skillId", skillId);
    response.emplace("readyAtMs", usage.readyAt);
    response.emplace("usesRemaining", remainingUses(usage.usesRemaining));
    return SkillError::none;
}

Json::Array Match::activeSkills(const Player& player) const {
    Json::Array result;
    const auto& ids = player.definition->activeSkillIds;
    for (std::size_t i = 0; i < ids.size(); ++i) {
        const auto& usage = player.activeSkillUses[i];
        const auto remaining = std::max<Milliseconds>(0, usage.readyAt - elapsedMs_);
        const bool exhausted = usage.usesRemaining == 0;
        const auto state = exhausted ? "exhausted" : remaining > 0 ? "cooldown" : "ready";
        const auto blocked = exhausted || remaining > 0
            ? std::string_view{} : blockReason(checkSupportEffect(player, ids[i], config_->skills.at(ids[i])));
        result.emplace_back(Json::Object{{"skillId", ids[i]}, {"readyAtMs", usage.readyAt}, {"remainingMs", remaining},
                                         {"state", state}, {"usesRemaining", remainingUses(usage.usesRemaining)},
                                         {"blockedReason", blocked.empty() ? Json{} : Json(blocked)}});
    }
    return result;
}

Json::Array Match::fieldSnapshots(const Player* viewer) const {
    Json::Array result;
    for (const auto& field : fields_) {
        if (viewer && !canSee(*viewer, field.position)) continue;
        result.emplace_back(Json::Object{{"fieldId", field.id},
                                         {"ownerPlayerId", canSeePlayer(viewer, field.ownerId) ? Json(field.ownerId) : Json{}},
                                         {"skillId", field.skillId}, {"x", field.position.x}, {"y", field.position.y},
                                         {"radius", field.radius}, {"speedMultiplier", field.speedMultiplier},
                                         {"expiresAtMs", field.expiresAt}});
    }
    return result;
}

Json::Array Match::supportSnapshots(const Player* viewer) const {
    Json::Array result;
    for (const auto& support : supports_) {
        if (viewer && !canSee(*viewer, support.position)) continue;
        const bool inTransit = elapsedMs_ < support.availableAt;
        const bool capacityBlocked = !support.claimedAt && !inTransit && support.kind == SupportKind::supply &&
                                     !voucherRoomFor(support.amount);
        const auto state = support.claimedAt ? "claimed" : inTransit || capacityBlocked ? "waiting" : "available";
        result.emplace_back(Json::Object{
            {"supportId", support.id}, {"ownerPlayerId", canSeePlayer(viewer, support.ownerId) ? Json(support.ownerId) : Json{}},
            {"skillId", support.skillId},
            {"kind", kindName(support.kind)}, {"state", state}, {"x", support.position.x}, {"y", support.position.y},
            {"pickupRange", support.pickupRange}, {"availableAtMs", support.availableAt}, {"expiresAtMs", support.expiresAt},
            {"claimedAtMs", support.claimedAt ? Json(*support.claimedAt) : Json{}},
            {"claimedByPlayerId", support.claimedAt && canSeePlayer(viewer, support.claimedBy) ? Json(support.claimedBy) : Json{}}, {"amount", support.amount},
            {"waitingReason", capacityBlocked ? Json("voucher_capacity") : Json{}},
        });
    }
    return result;
}

bool Match::canClaimSupport(const SupportObject& support) const {
    return !support.claimedAt && elapsedMs_ >= support.availableAt && elapsedMs_ < support.expiresAt &&
           (support.kind != SupportKind::supply || voucherRoomFor(support.amount));
}

std::optional<std::size_t> Match::nearestSupport(const Player& player, Milliseconds pressedAt) const {
    std::optional<std::size_t> best;
    double closest = std::numeric_limits<double>::infinity();
    for (std::size_t i = 0; i < supports_.size(); ++i) {
        const auto& support = supports_[i];
        if (pressedAt < support.availableAt || !canClaimSupport(support) || !canSee(player, support.position) ||
            (support.kind == SupportKind::ammo && player.ammo == std::numeric_limits<int>::max())) continue;
        const auto separation = distance(player.position, support.position);
        const bool betterType = best && separation == closest && support.kind == SupportKind::ammo &&
                                supports_[*best].kind != SupportKind::ammo;
        if ((separation < closest || betterType) &&
            reaches(player.position, support.position, support.pickupRange, doorClosed())) {
            closest = separation;
            best = i;
        }
    }
    return best;
}

void Match::claimSupport(Player& player, std::size_t index) {
    auto& support = supports_[index];
    if (!canClaimSupport(support)) return;
    auto& inventory = support.kind == SupportKind::ammo ? player.ammo : teamSupplyVouchers_;
    const auto amount = std::min(support.amount, std::numeric_limits<int>::max() - inventory);
    if (amount == 0) return;
    inventory += amount;
    support.claimedAt = elapsedMs_;
    support.claimedBy = player.id;
    events_.emplace_back(Json::Object{{"type", "supportClaimed"}, {"playerId", player.id},
                                      {"supportId", support.id}, {"kind", kindName(support.kind)},
                                      {"amount", amount}, {"teamSupplyVouchers", teamSupplyVouchers_}});
}

void Match::updateSupportObjects() {
    fields_.erase(std::remove_if(fields_.begin(), fields_.end(), [&](const Field& field) {
        return elapsedMs_ >= field.expiresAt;
    }), fields_.end());
    supports_.erase(std::remove_if(supports_.begin(), supports_.end(), [&](const SupportObject& support) {
        return elapsedMs_ >= support.expiresAt;
    }), supports_.end());
}

Match::Slowdown Match::effectiveSlowdown(const Enemy& enemy) const {
    Slowdown result = enemy.slowedUntil > elapsedMs_ ? Slowdown{enemy.slowMultiplier, enemy.slowedUntil} : Slowdown{1, 0};
    for (const auto& field : fields_) {
        if (field.speedMultiplier > result.multiplier || elapsedMs_ >= field.expiresAt ||
            !reaches(field.position, enemy.position, field.radius, doorClosed())) continue;
        const auto until = field.speedMultiplier == result.multiplier ? std::max(field.expiresAt, result.until) : field.expiresAt;
        result = {field.speedMultiplier, until};
    }
    return result;
}

} // namespace longnight
