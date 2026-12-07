/**
 * 客户自助定制页配置：
 * - price: 填入数字（如 19.9）后按钮自动显示价格，留 null 时仅显示解锁按钮
 * - apiBase: 填入你部署的订单校验与出链接口地址
 */
export const ORDER_CONFIG = {
    price: null,
    currency: '¥',
    brandName: 'Nocturne Starlight · 专属定制',
    apiBase: '',
    siteBase: new URL('..', import.meta.url).href.replace(/\/+$/, ''),
    maxPhotos: 12,
    payChannels: [
        { id: 'channel_a', label: '扫码方式一' },
        { id: 'channel_b', label: '扫码方式二' },
    ],
};
