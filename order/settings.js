/**
 * 客户自助定制页配置：
 * - price: 填入数字（如 19.9）后按钮自动显示价格，留 null 时仅显示解锁按钮
 * - apiBase: 上线自动回调后端时填入接口地址；留空时直接展示下方配置的静态二维码图片
 * - payChannels[].qrImage: 把你的收款码图片放进 order/ 目录并填相对路径（如 './qr-1.png'）
 */
export const ORDER_CONFIG = {
    price: null,
    currency: '¥',
    brandName: 'Nocturne Starlight · 专属定制',
    apiBase: '',
    siteBase: new URL('..', import.meta.url).href.replace(/\/+$/, ''),
    maxPhotos: 12,
    staticPayTip: '请长按或扫码完成付款，付款后将截图发给店主即可领取永久专属链接',
    payChannels: [
        { id: 'channel_a', label: '微信收款码', qrImage: './qr-1.png' },
        { id: 'channel_b', label: '支付宝收款码', qrImage: './qr-2.png' },
    ],
};
