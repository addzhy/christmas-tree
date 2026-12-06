/**
 * 手势判定（纯函数，不碰 DOM / Three.js / MediaPipe）。
 *
 * 为什么要单独拆出来：
 *   1. 误判的代价很高 —— 握拳时大拇指贴着食指，很容易被当成「捏合」直接抓照片。
 *   2. 阈值只能靠真手调，但状态机不该靠真手才能验证。
 *      拆成纯函数之后，可以在 Node 里喂人造关键点，把误判场景一条条钉死。
 *
 * 规则（与产品文案一致）：
 *   - 握拳（中/无名/小指蜷起）→ TREE
 *   - 张开手掌 → SCATTER
 *   - **只有在手掌张开的状态下**，把拇指与食指捏合，并且稳定 120ms → FOCUS
 *     其余三指蜷着（比如握拳/半握）时，即使拇指贴到食指也不会抓照片。
 */

/** 与 MediaPipe HandLandmarker 的下标一致。 */
const WRIST = 0;
const MIDDLE_MCP = 9;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const TIPS = [8, 12, 16, 20];
/** 除食指外的三根手指：捏合时它们必须还张着，才算「手掌张开」。 */
const PALM_TIPS = [12, 16, 20];

function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 把 21 个关键点压成几个可判定的数。
 * 全部除以 handSize（手腕→中指指根），手离摄像头远近就不会影响阈值。
 *
 * @param {Array<{x:number,y:number}>} lm
 * @param {{minHandSize:number}} cfg
 */
export function analyze(lm, cfg) {
    const wrist = lm[WRIST];
    const middleMcp = lm[MIDDLE_MCP];
    const handSize = dist(middleMcp, wrist);

    if (!Number.isFinite(handSize) || handSize < cfg.minHandSize) {
        return { ok: false, handSize };
    }

    const tipRatios = TIPS.map((i) => dist(lm[i], wrist) / handSize);
    const palmRatios = PALM_TIPS.map((i) => dist(lm[i], wrist) / handSize);

    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const extensionRatio = mean(tipRatios);
    const palmRatio = mean(palmRatios);
    const pinchRatio = dist(lm[THUMB_TIP], lm[INDEX_TIP]) / handSize;

    return {
        ok: true,
        handSize,
        extensionRatio,
        palmRatio,
        pinchRatio,
        // 握拳看三指，避免「捏合时食指收起」被误判成握拳
        isFist: palmRatio < cfg.fistExtensionRatio,
        isOpen: extensionRatio > cfg.openExtensionRatio,
        palmOpen: palmRatio > cfg.palmOpenRatio,
        centerX: middleMcp.x,
        centerY: middleMcp.y,
    };
}

export function createGestureState() {
    return { mode: 'TREE', pinchSince: 0 };
}

/**
 * 状态机。返回 `{ mode, action, reason }`：
 *   action: 'focus' 表示这一帧刚刚进入 FOCUS，调用方负责挑一张照片；
 *           'exit' 表示刚刚离开 FOCUS，调用方负责清掉 focusTarget。
 *
 * @param {ReturnType<typeof analyze>} m
 * @param {{mode:string, pinchSince:number}} state 会被就地修改（时间戳）
 * @param {number} now 毫秒
 */
export function decide(m, state, now, cfg) {
    if (!m.ok) {
        state.pinchSince = 0;
        return { mode: state.mode, action: null, reason: 'no-hand' };
    }

    const pinching = m.pinchRatio < cfg.pinchRatio;
    const released = m.pinchRatio > cfg.pinchReleaseRatio;

    // 已经在看照片：只有「松开」或「握拳」能退出，其余抖动一律扛住
    if (state.mode === 'FOCUS') {
        if (m.isFist) {
            state.pinchSince = 0;
            return { mode: 'TREE', action: 'exit', reason: 'fist' };
        }
        if (released) {
            state.pinchSince = 0;
            return { mode: 'SCATTER', action: 'exit', reason: 'release' };
        }
        return { mode: 'FOCUS', action: null, reason: 'hold' };
    }

    // 核心规则：张着掌捏合才算数
    if (pinching && m.palmOpen && !m.isFist) {
        if (!state.pinchSince) state.pinchSince = now;
        if (now - state.pinchSince >= cfg.pinchDwellMs) {
            return { mode: 'FOCUS', action: 'focus', reason: 'pinch' };
        }
        return { mode: state.mode, action: null, reason: 'arming' };
    }
    state.pinchSince = 0;

    if (m.isFist) return { mode: 'TREE', action: null, reason: 'fist' };
    if (m.isOpen) return { mode: 'SCATTER', action: null, reason: 'open' };

    // 中间地带保持现状，避免在阈值附近来回跳
    return { mode: state.mode, action: null, reason: 'idle' };
}
