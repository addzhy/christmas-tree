/**
 * 客户自助定制页配置：
 * - requireCode: true 时开启「专属兑换码使用限制」（收款后把带 ?code=xxx 的链接发给客户，用完即失效）
 * - freeMode: true 时跳过在线支付弹窗，直接核销兑换码生成专属链接
 */
export const ORDER_CONFIG = {
    freeMode: true,
    requireCode: true,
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
