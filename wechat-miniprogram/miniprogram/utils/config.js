'use strict';

const STORAGE_KEY = 'stockdojo_mp_api_cfg_v2';

const DEFAULT_CONFIG = {
  /** 'direct' = 手机直连 HTTPS 公开行情(体验版打开调试即可免电脑/免云费/支持5G) | 'local' = 本地代理 | 'cloud' = 微信云函数 */
  mode: 'direct',
  cloudEnvId: '',
  localBaseUrl: 'http://127.0.0.1:5173',
};

function loadApiConfig() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_CONFIG, ...saved };
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_CONFIG };
}

function saveApiConfig(cfg) {
  const merged = { ...DEFAULT_CONFIG, ...cfg };
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(STORAGE_KEY, merged);
    }
  } catch {
    // ignore
  }
  return merged;
}

module.exports = {
  CLOUD_ENV_ID: loadApiConfig().cloudEnvId,
  DEFAULT_CONFIG,
  loadApiConfig,
  saveApiConfig,
};
