#include "agent.h"

#include <algorithm>
#include <cstring>
#include <string.h>
#include <vector>

struct FsEntry {
    std::string name;
    bool dir = false;
    unsigned long long size = 0;
};

static std::string json_err(const char* op, const char* err) {
    StrOut oss;
    oss << OBFS("{\"ok\":0,\"op\":\"") << op << OBFS("\",\"error\":\"") << err << "\"}";
    return oss.str();
}

static std::string list_drives(size_t max_output) {
    wchar_t buf[512] = {};
    DWORD n = GetLogicalDriveStringsW(511, buf);
    StrOut oss;
    oss << OBFS("{\"ok\":1,\"op\":\"fs.list\",\"path\":\"*\",\"entries\":[");
    bool first = true;
    wchar_t* p = buf;
    DWORD used = 0;
    while (used < n && *p) {
        std::string name = wide_to_utf8(p);
        if (!first) {
            oss << ',';
        }
        first = false;
        oss << "{\"n\":\"" << json_escape(name) << "\",\"d\":1,\"s\":0}";
        used += static_cast<DWORD>(wcslen(p) + 1);
        p += wcslen(p) + 1;
        if (oss.str().size() > max_output - 32) {
            break;
        }
    }
    oss << "]}";
    return oss.str();
}

std::string fs_list_json(const std::string& path_utf8, size_t max_output) {
    if (path_utf8.empty() || path_utf8 == "*") {
        return list_drives(max_output);
    }

    std::wstring dir = utf8_to_wide(path_utf8);
    if (dir.empty()) {
        dir = utf8_to_wide(current_directory_utf8());
    }
    if (dir.empty()) {
        return json_err(OBFS("fs.list").c_str(), OBFS("no_cwd").c_str());
    }
    if (dir.back() == L':' && dir.size() == 2) {
        dir.push_back(L'\\');
    }

    std::string shown = wide_to_utf8(dir);
    std::wstring pattern = dir;
    if (pattern.back() != L'\\' && pattern.back() != L'/') {
        pattern.push_back(L'\\');
    }
    pattern += L'*';

    WIN32_FIND_DATAW fd = {};
    HANDLE h = FindFirstFileW(pattern.c_str(), &fd);
    if (h == INVALID_HANDLE_VALUE) {
        return json_err(OBFS("fs.list").c_str(), OBFS("not_found").c_str());
    }

    std::vector<FsEntry> entries;
    do {
        if (wcscmp(fd.cFileName, L".") == 0 || wcscmp(fd.cFileName, L"..") == 0) {
            continue;
        }
        FsEntry e;
        e.name = wide_to_utf8(fd.cFileName);
        e.dir = (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
        e.size = (static_cast<unsigned long long>(fd.nFileSizeHigh) << 32) | fd.nFileSizeLow;
        entries.push_back(std::move(e));
        if (entries.size() >= 500) {
            break;
        }
    } while (FindNextFileW(h, &fd));
    FindClose(h);

    std::sort(entries.begin(), entries.end(), [](const FsEntry& a, const FsEntry& b) {
        if (a.dir != b.dir) {
            return a.dir && !b.dir;
        }
        return _stricmp(a.name.c_str(), b.name.c_str()) < 0;
    });

    StrOut oss;
    oss << OBFS("{\"ok\":1,\"op\":\"fs.list\",\"path\":\"") << json_escape(shown) << OBFS("\",\"entries\":[");
    bool first = true;
    for (const auto& e : entries) {
        StrOut row;
        row << "{\"n\":\"" << json_escape(e.name) << "\",\"d\":" << (e.dir ? 1 : 0)
            << ",\"s\":" << e.size << '}';
        std::string piece = row.str();
        if (oss.str().size() + piece.size() + 2 > max_output) {
            break;
        }
        if (!first) {
            oss << ',';
        }
        first = false;
        oss << piece;
    }
    oss << "]}";
    return oss.str();
}
