/**
 * 客户自助定制页配置：
 * - freeMode: true + requireCode: true → 客户免费实时 3D 预览，输入你发放的一次性兑换码即可 3 秒自动加密出链
 * - apiBase: 阿里云函数计算 FC 公网接口地址
 */
export const ORDER_CONFIG = {
    freeMode: true,
    requireCode: true,
    price: 9.9,
    currency: '¥',
    brandName: 'Nocturne Starlight · 专属定制',
    apiBase: 'https://christmtree-api-nbgooefdci.cn-beijing.fcapp.run',
    siteBase: 'https://addzhy.github.io/christmas-tree',
    maxPhotos: 12,
    payChannels: [],
};
