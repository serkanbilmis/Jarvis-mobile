/**
 * Güvenli başlangıç: uygulama yüklenirken veya çalışırken ölümcül bir JS hatası olursa
 * uygulama kapanmak yerine hatayı ekranda gösterir (ekran görüntüsüyle hata ayıklanabilsin).
 */
import React from 'react';
import { registerRootComponent } from 'expo';
import CrashScreen from './src/ui/CrashScreen';

const crashListeners = new Set();
let lastFatal = null;

const defaultHandler = global.ErrorUtils?.getGlobalHandler?.();
global.ErrorUtils?.setGlobalHandler?.((error, isFatal) => {
  if (isFatal) {
    lastFatal = error;
    crashListeners.forEach((l) => l(error));
    return; // uygulamayı kapatma; hata ekranını göster
  }
  defaultHandler?.(error, isFatal);
});

class Boundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: lastFatal };
    this.onCrash = (e) => this.setState({ error: e });
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidMount() {
    crashListeners.add(this.onCrash);
  }
  componentWillUnmount() {
    crashListeners.delete(this.onCrash);
  }
  render() {
    if (this.state.error) return React.createElement(CrashScreen, { error: this.state.error });
    return this.props.children;
  }
}

let App;
try {
  App = require('./App').default;
} catch (e) {
  lastFatal = e;
  App = () => null;
}

function Root() {
  return React.createElement(Boundary, null, React.createElement(App));
}

registerRootComponent(Root);
