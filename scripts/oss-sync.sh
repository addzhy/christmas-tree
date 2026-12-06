#!/usr/bin/env bash
#
# 把 MediaPipe 的大文件从 git 仓库同步到阿里云 OSS。
#
# 由 .github/workflows/deploy-oss.yml 调用，也可以在本地手动跑：
#   export OSS_ACCESS_KEY_ID=...
#   export OSS_ACCESS_KEY_SECRET=...
#   bash scripts/oss-sync.sh            # 真上传
#   DRY_RUN=true bash scripts/oss-sync.sh   # 只演练
#
# 可选环境变量：
#   OSS_BUCKET     默认 shengdanadd
#   OSS_ENDPOINT   默认 oss-cn-beijing.aliyuncs.com
#   OSS_REGION     默认 cn-beijing
#   CACHE_CONTROL  默认 "public, max-age=3600"
#   DRY_RUN        true 时只打印不上传
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

OSS_BUCKET="${OSS_BUCKET:-shengdanadd}"
OSS_ENDPOINT="${OSS_ENDPOINT:-oss-cn-beijing.aliyuncs.com}"
OSS_REGION="${OSS_REGION:-cn-beijing}"
CACHE_CONTROL="${CACHE_CONTROL:-public, max-age=3600}"
DRY_RUN="${DRY_RUN:-false}"

if [[ -z "${OSS_ACCESS_KEY_ID:-}" || -z "${OSS_ACCESS_KEY_SECRET:-}" ]]; then
    echo "错误：缺少 OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET 环境变量。" >&2
    echo "      GitHub Actions 里请配置仓库 Secrets；本地请先 export。" >&2
    exit 1
fi

if ! command -v ossutil >/dev/null 2>&1; then
    echo "错误：没找到 ossutil。安装方法见 OSS自动化.md。" >&2
    exit 1
fi

# 本地文件|OSS 对象键|Content-Type
# Content-Type 必须显式指定：.mjs 若变成 octet-stream，浏览器会拒绝当 ES Module 加载。
FILES=(
    "vendor/mediapipe/vision_bundle.mjs|mediapipe/vision_bundle.mjs|application/javascript"
    "vendor/mediapipe/wasm/vision_wasm_internal.js|mediapipe/wasm/vision_wasm_internal.js|application/javascript"
    "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js|mediapipe/wasm/vision_wasm_nosimd_internal.js|application/javascript"
    "vendor/mediapipe/wasm/vision_wasm_internal.wasm|mediapipe/wasm/vision_wasm_internal.wasm|application/wasm"
    "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm|mediapipe/wasm/vision_wasm_nosimd_internal.wasm|application/wasm"
    "vendor/models/hand_landmarker.task|models/hand_landmarker.task|application/octet-stream"
)

for entry in "${FILES[@]}"; do
    IFS='|' read -r src key content_type <<< "$entry"

    if [[ ! -f "$src" ]]; then
        echo "错误：找不到 $src" >&2
        exit 1
    fi

    args=(
        cp "$src" "oss://${OSS_BUCKET}/${key}"
        --force
        --no-progress
        --content-type "$content_type"
        --cache-control "$CACHE_CONTROL"
        --endpoint "$OSS_ENDPOINT"
        --region "$OSS_REGION"
        --retry-times 5
    )
    [[ "$DRY_RUN" == "true" ]] && args+=(--dry-run)

    printf '→ %s (%s) %s\n' "$key" "$(du -h "$src" | cut -f1)" "$content_type"
    ossutil "${args[@]}"
done

if [[ "$DRY_RUN" == "true" ]]; then
    echo "演练完成：${#FILES[@]} 个对象，未写入。"
else
    echo "同步完成：${#FILES[@]} 个对象 → oss://${OSS_BUCKET}/"
fi
