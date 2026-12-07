/**
 * 客户自助定制页配置：
 * - freeMode: true 时关闭收费弹窗，直接完成本地加密并生成可体验的专属链接（方便自己当客户完整跑一遍）
 * - price: 恢复收费时填入数字（如 9.9）
 * - apiBase: 接好自动收款回调后端后填入接口地址
 */
export const ORDER_CONFIG = {
    freeMode: true,
    price: 9.9,
    currency: '¥',
    brandName: 'Nocturne Starlight · 专属定制',
    apiBase: '',
    siteBase: new URL('..', import.meta.url).href.replace(/\/+$/, ''),
    maxPhotos: 12,
    staticPayTip: '请长按或扫码完成付款，付款后将截图发给店主即可领取永久专属链接',
    payChannels: [
        { id: 'channel_a', label: '微信收款码', qrImage: './qr-1.jpg' },
        { id: 'channel_b', label: '支付宝收款码', qrImage: './qr-2.jpg' },
    ],
};
