#pragma once

#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace longnight {

struct Json {
    using Array = std::vector<Json>;
    using Object = std::map<std::string, Json, std::less<>>;
    using Value = std::variant<std::monostate, bool, double, std::string, Array, Object>;

    Json() = default;
    Json(bool value) : value(value) {}
    template <typename Number,
              std::enable_if_t<std::is_arithmetic_v<Number> && !std::is_same_v<Number, bool>, int> = 0>
    Json(Number number) : value(static_cast<double>(number)) {}
    Json(const char* text) : value(std::string(text)) {}
    Json(std::string_view text) : value(std::string(text)) {}
    Json(std::string text) : value(std::move(text)) {}
    Json(Array array) : value(std::move(array)) {}
    Json(Object object) : value(std::move(object)) {}

    template <typename T> const T* as() const { return std::get_if<T>(&value); }
    const Json* find(std::string_view key) const;

    template <typename T>
    const T* get(std::string_view key) const {
        const auto* entry = find(key);
        return entry == nullptr ? nullptr : entry->as<T>();
    }

    std::string dump() const;
    Value value;
};

bool validUtf8(std::string_view text);
std::optional<Json> parseJson(std::string_view text);
void appendJsonString(std::string& out, std::string_view text);

} // namespace longnight
