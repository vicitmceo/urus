#include "agent.h"

#include <vector>

static HINTERNET g_session = nullptr;

static void http_reset_session() {
    if (g_session) {
        WinHttpCloseHandle(g_session);
        g_session = nullptr;
    }
}

static HINTERNET http_session() {
    if (!g_session) {
        const std::wstring ua = agent_hidden_w(AGENT_HID_UA);
        g_session = WinHttpOpen(
            ua.c_str(),
            WINHTTP_ACCESS_TYPE_NO_PROXY,
            WINHTTP_NO_PROXY_NAME,
            WINHTTP_NO_PROXY_BYPASS,
            0);
        if (g_session) {
            WinHttpSetTimeouts(g_session, 10000, 10000, 20000, 20000);
            DWORD proto = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1 |
                WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_1 |
                WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2;
#ifdef WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3
            proto |= WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
#endif
            WinHttpSetOption(g_session, WINHTTP_OPTION_SECURE_PROTOCOLS, &proto, sizeof(proto));
        }
    }
    return g_session;
}

static std::wstring http_url_from_parts(bool https, const std::wstring& host, INTERNET_PORT port, const std::wstring& path) {
    std::wstring out = https ? agent_hidden_w(AGENT_HID_HTTPS) : agent_hidden_w(AGENT_HID_HTTP);
    out += host;
    const INTERNET_PORT def = https ? INTERNET_DEFAULT_HTTPS_PORT : INTERNET_DEFAULT_HTTP_PORT;
    if (port && port != def) {
        out += L":";
        out += std::to_wstring(static_cast<unsigned>(port));
    }
    out += path.empty() ? L"/" : path;
    return out;
}

static bool http_post_once(const std::wstring& url, const wchar_t* headers, const std::string& body, std::string& response) {
    response.clear();
    bool https = false;
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    if (!parse_http_url(url, https, host, port, path)) {
        return false;
    }
    HINTERNET session = http_session();
    if (!session) {
        return false;
    }
    HINTERNET connect = WinHttpConnect(session, host.c_str(), port, 0);
    if (!connect) {
        return false;
    }
    DWORD flags = https ? WINHTTP_FLAG_SECURE : 0;
    const std::wstring method = agent_hidden_w(AGENT_HID_POST);
    HINTERNET request = WinHttpOpenRequest(connect, method.c_str(), path.c_str(),
        nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!request) {
        WinHttpCloseHandle(connect);
        return false;
    }
    if (https) {
        DWORD secFlags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
            SECURITY_FLAG_IGNORE_CERT_DATE_INVALID |
            SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
            SECURITY_FLAG_IGNORE_CERT_WRONG_USAGE;
        WinHttpSetOption(request, WINHTTP_OPTION_SECURITY_FLAGS, &secFlags, sizeof(secFlags));
    }
    if (body.size() >= 2 && body[0] == 'M' && body[1] == ' ') {
        WinHttpSetTimeouts(request, 30000, 30000, 180000, 180000);
    }
#ifdef WINHTTP_DECOMPRESSION_FLAG_ALL
    {
        DWORD decomp = WINHTTP_DECOMPRESSION_FLAG_GZIP | WINHTTP_DECOMPRESSION_FLAG_DEFLATE;
        WinHttpSetOption(request, WINHTTP_OPTION_DECOMPRESSION, &decomp, sizeof(decomp));
    }
#endif
    BOOL ok = WinHttpSendRequest(request, headers, static_cast<DWORD>(-1L),
        body.empty() ? nullptr : const_cast<char*>(body.data()),
        static_cast<DWORD>(body.size()),
        static_cast<DWORD>(body.size()), 0);
    if (!ok || !WinHttpReceiveResponse(request, nullptr)) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        return false;
    }
    DWORD status = 0;
    DWORD statusSize = sizeof(status);
    WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize, WINHTTP_NO_HEADER_INDEX);
    std::vector<char> chunk(16384);
    for (;;) {
        DWORD avail = 0;
        if (!WinHttpQueryDataAvailable(request, &avail)) {
            break;
        }
        if (avail == 0) {
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), static_cast<DWORD>(chunk.size()), &read) || read == 0) {
                break;
            }
            response.append(chunk.data(), read);
            continue;
        }
        while (avail > 0) {
            DWORD take = avail > chunk.size() ? static_cast<DWORD>(chunk.size()) : avail;
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), take, &read) || read == 0) {
                break;
            }
            response.append(chunk.data(), read);
            avail -= read;
            if (response.size() > 2 * 1024 * 1024) {
                break;
            }
        }
        if (response.size() > 2 * 1024 * 1024) {
            break;
        }
    }
    WinHttpCloseHandle(request);
    WinHttpCloseHandle(connect);
    return status >= 200 && status < 300;
}

static bool http_post(const std::wstring& url, const wchar_t* headers, const std::string& body, std::string& response) {
    if (http_post_once(url, headers, body, response)) {
        return true;
    }
    http_reset_session();
    if (http_post_once(url, headers, body, response)) {
        return true;
    }
    bool https = false;
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    if (!parse_http_url(url, https, host, port, path) || !https) {
        return false;
    }
    const std::wstring fallback = http_url_from_parts(false, host, INTERNET_DEFAULT_HTTP_PORT, path);
    return http_post_once(fallback, headers, body, response);
}

bool http_post_form(const std::wstring& url, const std::string& body, std::string& response) {
    const std::wstring hdr = agent_hidden_w(AGENT_HID_FORM);
    return http_post(url, hdr.c_str(), body, response);
}

bool http_post_raw(const std::wstring& url, const wchar_t* content_type, const std::string& body, std::string& response) {
    std::wstring hdr = OBFSW(L"Content-Type: ");
    hdr += content_type ? content_type : OBFSW(L"application/octet-stream");
    hdr += L"\r\n";
    return http_post(url, hdr.c_str(), body, response);
}

static bool http_get_once(const std::wstring& url, std::string& bin, size_t max_bytes) {
    bin.clear();
    bool https = false;
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    if (!parse_http_url(url, https, host, port, path)) {
        return false;
    }
    HINTERNET session = http_session();
    if (!session) {
        return false;
    }
    HINTERNET connect = WinHttpConnect(session, host.c_str(), port, 0);
    if (!connect) {
        return false;
    }
    DWORD flags = https ? WINHTTP_FLAG_SECURE : 0;
    const std::wstring method = OBFSW(L"GET");
    HINTERNET request = WinHttpOpenRequest(connect, method.c_str(), path.c_str(),
        nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!request) {
        WinHttpCloseHandle(connect);
        return false;
    }
    if (https) {
        DWORD secFlags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
            SECURITY_FLAG_IGNORE_CERT_DATE_INVALID |
            SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
            SECURITY_FLAG_IGNORE_CERT_WRONG_USAGE;
        WinHttpSetOption(request, WINHTTP_OPTION_SECURITY_FLAGS, &secFlags, sizeof(secFlags));
    }
    BOOL ok = WinHttpSendRequest(request, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0);
    if (!ok || !WinHttpReceiveResponse(request, nullptr)) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        return false;
    }
    DWORD status = 0;
    DWORD statusSize = sizeof(status);
    WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize, WINHTTP_NO_HEADER_INDEX);
    std::vector<char> chunk(16384);
    for (;;) {
        agent_heartbeat_tick();
        DWORD avail = 0;
        if (!WinHttpQueryDataAvailable(request, &avail)) {
            break;
        }
        if (avail == 0) {
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), static_cast<DWORD>(chunk.size()), &read) || read == 0) {
                break;
            }
            bin.append(chunk.data(), read);
            if (bin.size() > max_bytes) {
                break;
            }
            continue;
        }
        while (avail > 0) {
            DWORD take = avail > chunk.size() ? static_cast<DWORD>(chunk.size()) : avail;
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), take, &read) || read == 0) {
                break;
            }
            bin.append(chunk.data(), read);
            avail -= read;
            if (bin.size() > max_bytes) {
                break;
            }
        }
        if (bin.size() > max_bytes) {
            break;
        }
    }
    WinHttpCloseHandle(request);
    WinHttpCloseHandle(connect);
    return status >= 200 && status < 300 && !bin.empty() && bin.size() <= max_bytes;
}

bool http_get_bin_max(const std::wstring& url, std::string& bin, size_t max_bytes) {
    if (max_bytes < 64) {
        max_bytes = 64;
    }
    if (http_get_once(url, bin, max_bytes)) {
        return true;
    }
    bool https = false;
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    if (!parse_http_url(url, https, host, port, path) || !https) {
        return false;
    }
    const std::wstring fallback = http_url_from_parts(false, host, INTERNET_DEFAULT_HTTP_PORT, path);
    return http_get_once(fallback, bin, max_bytes);
}

bool http_get_bin(const std::wstring& url, std::string& bin) {
    return http_get_bin_max(url, bin, 80ull * 1024ull * 1024ull);
}

static HINTERNET http_download_session() {
    static HINTERNET session = nullptr;
    if (!session) {
        const std::wstring ua = agent_hidden_w(AGENT_HID_UA);
        session = WinHttpOpen(
            ua.c_str(),
            WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
            WINHTTP_NO_PROXY_NAME,
            WINHTTP_NO_PROXY_BYPASS,
            0);
        if (session) {
            WinHttpSetTimeouts(session, 30000, 30000, 60000, 600000);
            DWORD proto = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1 |
                WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_1 |
                WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2;
#ifdef WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3
            proto |= WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
#endif
            WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &proto, sizeof(proto));
#ifdef WINHTTP_OPTION_REDIRECT_POLICY
            DWORD redir = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
            WinHttpSetOption(session, WINHTTP_OPTION_REDIRECT_POLICY, &redir, sizeof(redir));
#endif
        }
    }
    return session;
}

static bool http_download_once(const std::wstring& url, const std::wstring& dest_path, size_t max_bytes) {
    bool https = false;
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    if (!parse_http_url(url, https, host, port, path)) {
        return false;
    }
    HINTERNET session = http_download_session();
    if (!session) {
        return false;
    }
    HINTERNET connect = WinHttpConnect(session, host.c_str(), port, 0);
    if (!connect) {
        return false;
    }
    DWORD flags = https ? WINHTTP_FLAG_SECURE : 0;
    const std::wstring method = OBFSW(L"GET");
    HINTERNET request = WinHttpOpenRequest(connect, method.c_str(), path.c_str(),
        nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!request) {
        WinHttpCloseHandle(connect);
        return false;
    }
    if (https) {
        DWORD secFlags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
            SECURITY_FLAG_IGNORE_CERT_DATE_INVALID |
            SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
            SECURITY_FLAG_IGNORE_CERT_WRONG_USAGE;
        WinHttpSetOption(request, WINHTTP_OPTION_SECURITY_FLAGS, &secFlags, sizeof(secFlags));
    }
#ifdef WINHTTP_DECOMPRESSION_FLAG_ALL
    {
        DWORD decomp = WINHTTP_DECOMPRESSION_FLAG_GZIP | WINHTTP_DECOMPRESSION_FLAG_DEFLATE;
        WinHttpSetOption(request, WINHTTP_OPTION_DECOMPRESSION, &decomp, sizeof(decomp));
    }
#endif
    BOOL ok = WinHttpSendRequest(request, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0);
    if (!ok || !WinHttpReceiveResponse(request, nullptr)) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        return false;
    }
    DWORD status = 0;
    DWORD statusSize = sizeof(status);
    WinHttpQueryHeaders(request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_HEADER_NAME_BY_INDEX, &status, &statusSize, WINHTTP_NO_HEADER_INDEX);
    if (status < 200 || status >= 300) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        return false;
    }
    HANDLE hf = CreateFileW(dest_path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (hf == INVALID_HANDLE_VALUE) {
        WinHttpCloseHandle(request);
        WinHttpCloseHandle(connect);
        return false;
    }
    std::vector<char> chunk(65536);
    size_t total = 0;
    bool good = true;
    for (;;) {
        agent_heartbeat_tick();
        DWORD avail = 0;
        if (!WinHttpQueryDataAvailable(request, &avail)) {
            good = false;
            break;
        }
        if (avail == 0) {
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), static_cast<DWORD>(chunk.size()), &read) || read == 0) {
                break;
            }
            DWORD written = 0;
            if (!WriteFile(hf, chunk.data(), read, &written, nullptr) || written != read) {
                good = false;
                break;
            }
            total += read;
            if (total > max_bytes) {
                good = false;
                break;
            }
            continue;
        }
        while (avail > 0) {
            agent_heartbeat_tick();
            DWORD take = avail > chunk.size() ? static_cast<DWORD>(chunk.size()) : avail;
            DWORD read = 0;
            if (!WinHttpReadData(request, chunk.data(), take, &read) || read == 0) {
                good = false;
                break;
            }
            DWORD written = 0;
            if (!WriteFile(hf, chunk.data(), read, &written, nullptr) || written != read) {
                good = false;
                break;
            }
            total += read;
            avail -= read;
            if (total > max_bytes) {
                good = false;
                break;
            }
        }
        if (!good) {
            break;
        }
    }
    FlushFileBuffers(hf);
    CloseHandle(hf);
    WinHttpCloseHandle(request);
    WinHttpCloseHandle(connect);
    if (!good || total < 64) {
        DeleteFileW(dest_path.c_str());
        return false;
    }
    return true;
}

bool http_download_file(const std::wstring& url, const std::wstring& dest_path) {
    const size_t max_bytes = 260ull * 1024ull * 1024ull;
    for (int attempt = 0; attempt < 4; ++attempt) {
        agent_heartbeat_tick();
        if (http_download_once(url, dest_path, max_bytes)) {
            return true;
        }
        DeleteFileW(dest_path.c_str());
        bool https = false;
        std::wstring host;
        INTERNET_PORT port = 0;
        std::wstring path;
        if (parse_http_url(url, https, host, port, path) && https) {
            const std::wstring fallback = http_url_from_parts(false, host, INTERNET_DEFAULT_HTTP_PORT, path);
            if (http_download_once(fallback, dest_path, max_bytes)) {
                return true;
            }
            DeleteFileW(dest_path.c_str());
        }
        Sleep(800 + static_cast<DWORD>(attempt) * 400);
    }
    return false;
}
