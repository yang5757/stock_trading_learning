const themeUtil = require('./utils/theme');
const config = require('./utils/config');

App({
  globalData: {
    appearance: null,
    pendingBlindScenario: null,
  },

  onLaunch() {
    const appearance = themeUtil.loadAppearance();
    this.globalData.appearance = appearance;
    themeUtil.applyNavBarTheme(appearance);

    // Initialize WeChat CloudBase if available and configured
    if (wx.cloud && config.CLOUD_ENV_ID) {
      try {
        wx.cloud.init({
          env: config.CLOUD_ENV_ID,
          traceUser: false,
        });
      } catch (e) {
        console.warn('wx.cloud.init skipped:', e);
      }
    }
  },
});
