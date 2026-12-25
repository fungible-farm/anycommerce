// Vega spike host (docs/vega-spike.md). Based on the vegaWebview template.
// Loads a page in the Vega WebView, logs the probe JSON from assets/probe.html, and
// bridges page -> native messages (IAP added in src/iap.ts).
import {WebView} from '@amazon-devices/webview';
import * as React from 'react';
import {useCallback, useRef, useState} from 'react';
import {View, StyleSheet, Text, ScrollView} from 'react-native';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {
  SslErrorData,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewNavigationEvent,
} from '@amazon-devices/webview/dist/types/WebViewTypes';
import {handleIap} from './iap';

// Page to load: probe | storefront | an https URL. Set at build time in src/source.ts.
import {REPORT_URL, SOURCE_URI} from './source';

const report = (line: string) => {
  if (!REPORT_URL) return;
  fetch(REPORT_URL, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: line}).catch(() => {});
};

const ERRORS_JS = `window.__spikeErrors = [];
window.addEventListener('error', function(e){ window.__spikeErrors.push(String(e.message || (e.target && (e.target.src || e.target.href)) || e)); }, true);
window.addEventListener('unhandledrejection', function(e){ window.__spikeErrors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)); });
true;`;

const STATE_JS = `(function(){
  var app = document.querySelector('#app');
  window.ReactNativeWebView.postMessage(JSON.stringify({type:'state', href: location.href,
    mounted: !!(app && app.children.length), text: app ? app.innerText.slice(0, 200) : null,
    errors: window.__spikeErrors || []}));
})();true;`;

export const App = () => {
  const webRef = useRef<any>(null);
  const [log, setLog] = useState<string[]>([]);
  const push = useCallback((line: string) => {
    console.info(`[vega-spike] ${line}`);
    report(line);
    setLog(l => [line, ...l].slice(0, 30));
  }, []);
  usePreventHideSplashScreen();
  const hideSplashScreenCallback = useHideSplashScreenCallback();

  const reply = useCallback((res: unknown) => {
    webRef.current?.injectJavaScript(
      `window.__iapResult && window.__iapResult(${JSON.stringify(res)});true;`,
    );
  }, []);

  const onMessage = useCallback(
    (event: {nativeEvent: {data: string}}) => {
      const data = event.nativeEvent.data;
      let msg: any;
      try {
        msg = JSON.parse(data);
      } catch {
        push(`message (non-JSON): ${data}`);
        return;
      }
      if (msg.type === 'probe') {
        push(`PROBE ${data}`);
      } else if (typeof msg.type === 'string' && msg.type.startsWith('iap.')) {
        handleIap(msg, push).then(reply);
      } else {
        push(`message: ${data}`);
      }
    },
    [push, reply],
  );

  return (
    <View style={styles.container}>
      <WebView
        ref={webRef}
        style={styles.webview}
        allowSystemKeyEvents
        allowsDefaultMediaControl
        domStorageEnabled
        hasTVPreferredFocus
        javaScriptEnabled
        allowFileAccess
        mediaPlaybackRequiresUserAction={false}
        mixedContentMode="compatibility"
        source={{uri: SOURCE_URI}}
        injectedJavaScriptBeforeContentLoaded={ERRORS_JS}
        onMessage={onMessage}
        onLoad={(_event: WebViewNavigationEvent) => {
          push(`loaded ${SOURCE_URI}`);
          hideSplashScreenCallback();
          // Spike: report what the page rendered (the storefront posts nothing by itself).
          setTimeout(() => webRef.current?.injectJavaScript(STATE_JS), 4000);
          if (SOURCE_URI.includes('storefront')) {
            setTimeout(() => webRef.current?.injectJavaScript("location.hash='#/cart';true;"), 5000);
            setTimeout(() => webRef.current?.injectJavaScript(STATE_JS), 7000);
          }
        }}
        onError={({nativeEvent: {code, url, description}}: WebViewErrorEvent) => {
          push(`[onError] (${code}: ${url}) ${description}`);
        }}
        onHttpError={({
          nativeEvent: {url, statusCode: code, description},
        }: WebViewHttpErrorEvent) => {
          push(`[onHttpError] (${code}: ${url}) ${description}`);
        }}
        onSslError={({code, url, description}: SslErrorData) => {
          push(`[onSslError] (${code}: ${url}) ${description}`);
        }}
      />
      <ScrollView style={styles.log}>
        {log.map((l, i) => (
          <Text key={i} style={styles.line}>
            {l}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, flexDirection: 'row', backgroundColor: '#000000'},
  webview: {flex: 3, backgroundColor: '#000000'},
  log: {flex: 2, padding: 12},
  line: {color: '#99ff99', fontSize: 14, marginBottom: 6},
});
