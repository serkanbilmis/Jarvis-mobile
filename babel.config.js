module.exports = function (api) {
  api.cache(true);
  // babel-preset-expo, react-native-reanimated/worklets eklentisini otomatik ekler.
  return { presets: ['babel-preset-expo'] };
};
