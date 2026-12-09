#include "json.hpp"

#include <charconv>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <utility>

namespace longnight {
namespace {

constexpr char hexDigits[] = "0123456789abcdef";
constexpr unsigned maxDepth = 32;

bool surrogate(std::uint32_t cp) {
    return cp >= 0xd800 && cp <= 0xdfff;
}

void appendUtf8(std::string& out, std::uint32_t cp) {
    if (cp < 0x80) {
        out += static_cast<char>(cp);
    } else if (cp < 0x800) {
        out += static_cast<char>(0xc0 | (cp >> 6));
        out += static_cast<char>(0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
        out += static_cast<char>(0xe0 | (cp >> 12));
        out += static_cast<char>(0x80 | ((cp >> 6) & 0x3f));
        out += static_cast<char>(0x80 | (cp & 0x3f));
    } else {
        out += static_cast<char>(0xf0 | (cp >> 18));
        out += static_cast<char>(0x80 | ((cp >> 12) & 0x3f));
        out += static_cast<char>(0x80 | ((cp >> 6) & 0x3f));
        out += static_cast<char>(0x80 | (cp & 0x3f));
    }
}

bool digit(char ch) {
    return ch >= '0' && ch <= '9';
}

class JsonReader {
public:
    explicit JsonReader(std::string_view text) : text_(text) {}

    std::optional<Json> read() {
        Json result;
        space();
        if (!value(1, result)) return std::nullopt;
        space();
        if (pos_ != text_.size()) return std::nullopt;
        return result;
    }

private:
    char peek() const { return pos_ == text_.size() ? '\0' : text_[pos_]; }

    bool take(char ch) {
        if (peek() != ch) return false;
        ++pos_;
        return true;
    }

    void space() {
        while (peek() == ' ' || peek() == '\t' || peek() == '\n' || peek() == '\r') ++pos_;
    }

    bool hex4(std::uint32_t& cp) {
        cp = 0;
        for (int digitIndex = 0; digitIndex < 4; ++digitIndex) {
            const char ch = peek();
            int value;
            if (digit(ch)) value = ch - '0';
            else if (ch >= 'a' && ch <= 'f') value = ch - 'a' + 10;
            else if (ch >= 'A' && ch <= 'F') value = ch - 'A' + 10;
            else return false;
            cp = cp * 16 + value;
            ++pos_;
        }
        return true;
    }

    bool escaped(std::string& out) {
        if (pos_ == text_.size()) return false;
        switch (text_[pos_++]) {
            case '"': out += '"'; return true;
            case '\\': out += '\\'; return true;
            case '/': out += '/'; return true;
            case 'b': out += '\b'; return true;
            case 'f': out += '\f'; return true;
            case 'n': out += '\n'; return true;
            case 'r': out += '\r'; return true;
            case 't': out += '\t'; return true;
            case 'u': {
                std::uint32_t cp;
                if (!hex4(cp)) return false;
                if (cp >= 0xd800 && cp <= 0xdbff) {
                    std::uint32_t low;
                    if (!take('\\') || !take('u') || !hex4(low) || low < 0xdc00 || low > 0xdfff) {
                        return false;
                    }
                    cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
                } else if (surrogate(cp)) {
                    return false;
                }
                appendUtf8(out, cp);
                return true;
            }
            default: return false;
        }
    }

    bool string(std::string& out) {
        if (!take('"')) return false;
        while (pos_ < text_.size()) {
            const auto ch = static_cast<unsigned char>(text_[pos_++]);
            if (ch == '"') return true;
            if (ch < 0x20) return false;
            if (ch == '\\') {
                if (!escaped(out)) return false;
            } else {
                out += static_cast<char>(ch);
            }
        }
        return false;
    }

    bool number(Json& result) {
        const auto start = pos_;
        take('-');
        if (!digit(peek())) return false;
        if (!take('0')) {
            do { ++pos_; } while (digit(peek()));
        }
        if (take('.')) {
            if (!digit(peek())) return false;
            do { ++pos_; } while (digit(peek()));
        }
        if (take('e') || take('E')) {
            if (!take('+')) take('-');
            if (!digit(peek())) return false;
            do { ++pos_; } while (digit(peek()));
        }
        double number;
        const auto end = text_.data() + pos_;
        const auto parsed = std::from_chars(text_.data() + start, end, number);
        if (parsed.ec != std::errc{} || parsed.ptr != end || !std::isfinite(number)) return false;
        result = Json(number);
        return true;
    }

    bool literal(std::string_view word) {
        if (text_.substr(pos_, word.size()) != word) return false;
        pos_ += word.size();
        return true;
    }

    bool value(unsigned depth, Json& result) {
        if (depth > maxDepth) return false;
        switch (peek()) {
            case '{':
                return object(depth, result.value.emplace<Json::Object>());
            case '[':
                return array(depth, result.value.emplace<Json::Array>());
            case '"':
                return string(result.value.emplace<std::string>());
            case 't':
                result = Json(true);
                return literal("true");
            case 'f':
                result = Json(false);
                return literal("false");
            case 'n':
                return literal("null");
            default:
                return number(result);
        }
    }

    bool object(unsigned depth, Json::Object& fields) {
        if (!take('{')) return false;
        space();
        if (take('}')) return true;
        do {
            space();
            std::string key;
            if (!string(key)) return false;
            space();
            if (!take(':')) return false;
            space();
            Json item;
            if (!value(depth + 1, item) || !fields.emplace(std::move(key), std::move(item)).second) {
                return false;
            }
            space();
        } while (take(','));
        return take('}');
    }

    bool array(unsigned depth, Json::Array& items) {
        if (!take('[')) return false;
        space();
        if (take(']')) return true;
        do {
            space();
            items.emplace_back();
            if (!value(depth + 1, items.back())) return false;
            space();
        } while (take(','));
        return take(']');
    }

    std::string_view text_;
    std::size_t pos_ = 0;
};

} // namespace

bool validUtf8(std::string_view text) {
    for (std::size_t pos = 0; pos < text.size();) {
        const auto first = static_cast<unsigned char>(text[pos++]);
        if (first < 0x80) continue;

        unsigned extra;
        std::uint32_t cp, minimum;
        if (first >= 0xc2 && first <= 0xdf) {
            extra = 1;
            cp = first & 0x1f;
            minimum = 0x80;
        } else if (first >= 0xe0 && first <= 0xef) {
            extra = 2;
            cp = first & 0x0f;
            minimum = 0x800;
        } else if (first >= 0xf0 && first <= 0xf4) {
            extra = 3;
            cp = first & 7;
            minimum = 0x10000;
        } else {
            return false;
        }

        if (extra > text.size() - pos) return false;
        for (unsigned i = 0; i < extra; ++i) {
            const auto next = static_cast<unsigned char>(text[pos++]);
            if ((next & 0xc0) != 0x80) return false;
            cp = (cp << 6) | (next & 0x3f);
        }
        if (cp < minimum || cp > 0x10ffff || surrogate(cp)) return false;
    }
    return true;
}

const Json* Json::find(std::string_view key) const {
    const auto* fields = as<Object>();
    if (fields == nullptr) return nullptr;
    const auto found = fields->find(key);
    return found == fields->end() ? nullptr : &found->second;
}

std::optional<Json> parseJson(std::string_view text) {
    return JsonReader(text).read();
}

void appendJsonString(std::string& out, std::string_view text) {
    out += '"';
    for (unsigned char ch : text) {
        if (ch == '"' || ch == '\\') {
            out += '\\';
            out += static_cast<char>(ch);
        } else if (ch < 0x20) {
            out += "\\u00";
            out += hexDigits[ch >> 4];
            out += hexDigits[ch & 15];
        } else {
            out += static_cast<char>(ch);
        }
    }
    out += '"';
}

namespace {

void writeJson(std::string& out, const Json& json) {
    if (const auto* text = json.as<std::string>()) {
        appendJsonString(out, *text);
    } else if (const auto* number = json.as<double>()) {
        char buffer[64];
        const auto written = std::to_chars(buffer, buffer + sizeof(buffer), *number);
        if (written.ec != std::errc{}) throw std::logic_error("Cannot encode JSON number.");
        out.append(buffer, written.ptr);
    } else if (const auto* value = json.as<bool>()) {
        out += *value ? "true" : "false";
    } else if (const auto* array = json.as<Json::Array>()) {
        out += '[';
        bool first = true;
        for (const auto& item : *array) {
            if (!first) out += ',';
            first = false;
            writeJson(out, item);
        }
        out += ']';
    } else if (const auto* object = json.as<Json::Object>()) {
        out += '{';
        bool first = true;
        for (const auto& [key, item] : *object) {
            if (!first) out += ',';
            first = false;
            appendJsonString(out, key);
            out += ':';
            writeJson(out, item);
        }
        out += '}';
    } else {
        out += "null";
    }
}

} // namespace

std::string Json::dump() const {
    std::string out;
    writeJson(out, *this);
    return out;
}

} // namespace longnight
