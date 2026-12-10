let sdk;

/** Loads Facebook's JS SDK once. Rejects if the script is blocked (ad blockers often block it). */
function loadSdk(appId) {
  sdk ??= new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, version: 'v21.0', xfbml: false });
      resolve(window.FB);
    };
    const script = Object.assign(document.createElement('script'), {
      src: 'https://connect.facebook.net/en_US/sdk.js', async: true, crossOrigin: 'anonymous',
      onerror: () => reject(new Error('Facebook SDK did not load')),
    });
    document.head.appendChild(script);
  });
  return sdk;
}

/**
 * The access token of the Facebook user in this browser, only if they already approved this app
 * (their first "Continue with Facebook"). Otherwise null: Facebook never logs in a new visitor silently.
 */
export async function facebookAccessToken(appId) {
  const FB = await loadSdk(appId);
  return new Promise((resolve) => {
    FB.getLoginStatus((r) => resolve(r?.status === 'connected' ? r.authResponse.accessToken : null));
  });
}
