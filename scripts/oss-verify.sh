#!/usr/bin/env bash
#
# 校验阿里云 OSS 上的资源是不是「仓库里这一版」。
#
# 检查三件事：
#   1. HTTP 200，且 Content-Type 正确（.mjs/.js 必须是 JS，.wasm 必须是 application/wasm）
#   2. ETag 等于本地文件的 MD5（说明内容完全一致，不是旧版本）
#   3. 带 Origin 请求时返回 CORS 头（跨域加载 wasm 必须）
#
# 只读，不改任何东西。GitHub Actions 最后一步会跑它。
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

OSS_BUCKET="${OSS_BUCKET:-shengdanadd}"
OSS_ENDPOINT="${OSS_ENDPOINT:-oss-cn-beijing.aliyuncs.com}"
OSS_PUBLIC_BASE="${OSS_PUBLIC_BASE:-https://${OSS_BUCKET}.${OSS_ENDPOINT}}"
ORIGIN="${ORIGIN:-https://addzhy.github.io}"

md5_of() {
    if command -v md5sum >/dev/null 2>&1; then
        md5sum "$1" | cut -d' ' -f1
    else
        md5 -q "$1"
    fi
}

header_of() {
    # $1 = 响应头文件, $2 = 头名（小写）
    awk -F': ' -v name="$2" 'tolower($1) == name { print $2 }' "$1" | tr -d '\r' | head -n 1
}

FILES=(
    "vendor/mediapipe/vision_bundle.mjs|mediapipe/vision_bundle.mjs|js"
    "vendor/mediapipe/wasm/vision_wasm_internal.js|mediapipe/wasm/vision_wasm_internal.js|js"
    "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js|mediapipe/wasm/vision_wasm_nosimd_internal.js|js"
    "vendor/mediapipe/wasm/vision_wasm_internal.wasm|mediapipe/wasm/vision_wasm_internal.wasm|wasm"
    "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm|mediapipe/wasm/vision_wasm_nosimd_internal.wasm|wasm"
    "vendor/models/hand_landmarker.task|models/hand_landmarker.task|bin"
)

header_file="$(mktemp)"
trap 'rm -f "$header_file"' EXIT

failed=0

for entry in "${FILES[@]}"; do
    IFS='|' read -r src key kind <<< "$entry"
    url="${OSS_PUBLIC_BASE}/${key}"

    # 用 HEAD，避免把 17MB 的内容真的下载下来；跨境网络会抖，所以带重试
    status="$(curl -sS -I -o /dev/null -D "$header_file" -w '%{http_code}' \
        --retry 3 --retry-delay 2 --retry-all-errors \
        -H "Origin: ${ORIGIN}" --max-time 120 "$url" || echo "000")"

    content_type="$(header_of "$header_file" "content-type")"
    etag="$(header_of "$header_file" "etag" | tr -d '"' | tr '[:upper:]' '[:lower:]')"
    acao="$(header_of "$header_file" "access-control-allow-origin")"
    local_md5="$(md5_of "$src")"

    problems=()

    [[ "$status" == "200" ]] || problems+=("HTTP ${status}")

    case "$kind" in
        js)
            [[ "$content_type" == "application/javascript" || "$content_type" == "text/javascript" ]] \
                || problems+=("Content-Type=${content_type:-空}，应为 application/javascript")
            ;;
        wasm)
            [[ "$content_type" == "application/wasm" ]] \
                || problems+=("Content-Type=${content_type:-空}，应为 application/wasm")
            ;;
        bin)
            [[ -n "$content_type" ]] || problems+=("Content-Type 为空")
            ;;
    esac

    if [[ "$etag" != "$local_md5" ]]; then
        problems+=("ETag=${etag:-空}，本地 MD5=${local_md5}（线上不是这一版）")
    fi

    [[ -n "$acao" ]] || problems+=("缺少 Access-Control-Allow-Origin（跨域加载会失败）")

    if [[ ${#problems[@]} -gt 0 ]]; then
        failed=1
        printf '✗ %s\n' "$key"
        for p in "${problems[@]}"; do
            printf '    - %s\n' "$p"
        done
    else
        printf '✓ %s  %s  %s\n' "$key" "$content_type" "${etag:0:8}…"
    fi
done

if [[ "$failed" -ne 0 ]]; then
    echo "" >&2
    echo "校验失败：线上资源和仓库不一致，或响应头不对。" >&2
    exit 1
fi

echo ""
echo "校验通过：${#FILES[@]} 个对象与仓库一致，Content-Type 和 CORS 都正常。"
