'use strict';

const themeUtil = require('../../utils/theme');
const config = require('../../utils/config');

Page({
  data: {
    rootClass: 'app-root',
    appearance: themeUtil.DEFAULT_APPEARANCE,
    fontTiers: themeUtil.FONT_TIERS,
    surfaces: themeUtil.SURFACE_LIST,
    accents: themeUtil.ACCENT_LIST,
    apiCfg: config.DEFAULT_CONFIG,
  },

  onShow() {
    const appearance = themeUtil.loadAppearance();
    const apiCfg = config.loadApiConfig();
    this.setData({
      appearance,
      apiCfg,
      rootClass: themeUtil.buildRootClass(appearance),
    });
    themeUtil.applyNavBarTheme(appearance);
  },

  _apply(next) {
    const saved = themeUtil.saveAppearance(next);
    const app = getApp();
    if (app && app.globalData) app.globalData.appearance = saved;
    this.setData({
      appearance: saved,
      rootClass: themeUtil.buildRootClass(saved),
    });
  },

  onSetFont(e) {
    this._apply({ ...this.data.appearance, fontTier: e.currentTarget.dataset.tier });
  },

  onSetSurface(e) {
    this._apply({ ...this.data.appearance, surface: e.currentTarget.dataset.surface });
  },

  onSetAccent(e) {
    this._apply({ ...this.data.appearance, accent: e.currentTarget.dataset.accent });
  },

  toggleCnColors() {
    this._apply({ ...this.data.appearance, cnColors: !this.data.appearance.cnColors });
  },

  resetAppearance() {
    this._apply(themeUtil.DEFAULT_APPEARANCE);
  },

  onSetApiMode(e) {
    this.setData({ apiCfg: { ...this.data.apiCfg, mode: e.currentTarget.dataset.mode } });
  },

  onLocalUrlInput(e) {
    this.setData({ apiCfg: { ...this.data.apiCfg, localBaseUrl: e.detail.value } });
  },

  onCloudEnvInput(e) {
    this.setData({ apiCfg: { ...this.data.apiCfg, cloudEnvId: e.detail.value } });
  },

  saveApiConfig() {
    const saved = config.saveApiConfig(this.data.apiCfg);
    if (saved.mode === 'cloud' && saved.cloudEnvId && wx.cloud) {
      try {
        wx.cloud.init({ env: saved.cloudEnvId, traceUser: false });
      } catch {
        // ignore re-init warning
      }
    }
    wx.showToast({ title: '数据源配置已保存', icon: 'success' });
  },
});
