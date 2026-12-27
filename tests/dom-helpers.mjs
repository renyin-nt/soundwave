import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nativeFetch = globalThis.fetch.bind(globalThis);

export async function waitUntil(check, { timeout = 6000, interval = 30, label = '条件' } = {}) {
  const deadline = Date.now() + timeout;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`等待超时：${label}${lastError ? `（${lastError.message}）` : ''}`);
}

export async function bootDom({ htmlFile, baseUrl, appFile, cookie = '', appScriptQuery = '' }) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => {
    if (!/Not implemented: window\.scrollTo/.test(error.message)) errors.push(`[jsdom] ${error.message}`);
  });
  virtualConsole.on('error', (...args) => errors.push(`[console.error] ${args.map(String).join(' ')}`));
  const dom = new JSDOM(html, {
    url: new URL(appFile.endsWith('admin.js') ? '/admin' : '/', baseUrl).href,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  let jar = cookie || '';

  function setGlobals() {
    const assign = (key, value) => {
      try {
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
      } catch {
        // 某些 Node 全局属性只读，测试不需要该属性
      }
    };
    assign('window', window);
    assign('document', window.document);
    assign('navigator', window.navigator);
    assign('location', window.location);
    assign('HTMLElement', window.HTMLElement);
    assign('HTMLDialogElement', window.HTMLDialogElement);
    assign('Element', window.Element);
    assign('Node', window.Node);
    assign('Event', window.Event);
    assign('CustomEvent', window.CustomEvent);
    assign('MouseEvent', window.MouseEvent);
    assign('KeyboardEvent', window.KeyboardEvent);
    assign('FileReader', window.FileReader);
    assign('Image', window.Image);
    assign('getComputedStyle', window.getComputedStyle.bind(window));
    assign('requestAnimationFrame', window.requestAnimationFrame.bind(window));
    assign('cancelAnimationFrame', window.cancelAnimationFrame.bind(window));
  }

  const wrappedFetch = async (input, init = {}) => {
    const requestUrl = typeof input === 'string' ? new URL(input, baseUrl).href : input;
    const headers = new Headers(init.headers || {});
    if (jar) headers.set('Cookie', jar);
    const response = await nativeFetch(requestUrl, { ...init, headers });
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const setCookie of setCookies) {
      const first = setCookie.split(';')[0];
      if (first.startsWith('sw_session=')) {
        const value = first.slice('sw_session='.length);
        jar = value ? first : '';
      }
    }
    return response;
  };
  setGlobals();
  Object.defineProperty(globalThis, 'fetch', { value: wrappedFetch, configurable: true, writable: true });
  window.fetch = wrappedFetch;
  window.scrollTo = () => {};
  window.matchMedia = () => ({
    matches: false,
    media: '',
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() { return false; },
  });
  window.document.execCommand = () => true;
  if (!window.navigator.clipboard) {
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText: async () => {} },
      configurable: true,
    });
  }
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });

  const dialogProto = window.HTMLDialogElement.prototype;
  Object.defineProperty(dialogProto, 'open', {
    configurable: true,
    get() { return this.hasAttribute('open'); },
    set(value) {
      if (value) this.setAttribute('open', '');
      else this.removeAttribute('open');
    },
  });
  dialogProto.showModal = function showModal() {
    if (this.hasAttribute('open')) return;
    this.setAttribute('open', '');
    this.dispatchEvent(new window.Event('toggle'));
  };
  dialogProto.show = function show() {
    if (this.hasAttribute('open')) return;
    this.setAttribute('open', '');
    this.dispatchEvent(new window.Event('toggle'));
  };
  dialogProto.close = function close(returnValue = '') {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.returnValue = String(returnValue);
    this.dispatchEvent(new window.Event('close'));
  };

  const moduleUrl = `${pathToFileURL(path.resolve(appFile)).href}${appScriptQuery ? `?${appScriptQuery}` : ''}`;
  await import(moduleUrl);
  return {
    dom,
    window,
    document: window.document,
    errors,
    getCookie: () => jar,
    setCookie: (value) => { jar = value; },
  };
}

export function setValue(document, selector, value) {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`找不到表单元素：${selector}`);
  element.focus();
  if (element.type === 'checkbox' || element.type === 'radio') {
    if (element.type === 'radio') {
      document.querySelectorAll(`input[name="${element.name}"]`).forEach((input) => { input.checked = false; });
    }
    element.checked = Boolean(value);
  } else {
    element.value = String(value);
  }
  element.dispatchEvent(new window.Event('input', { bubbles: true }));
  element.dispatchEvent(new window.Event('change', { bubbles: true }));
  return element;
}

export function click(document, selector) {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`找不到点击目标：${selector}`);
  element.click();
  return element;
}

export function text(document, selector) {
  return document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() || '';
}

export async function apiClient(baseUrl, initialCookie = '') {
  let cookie = initialCookie;
  async function request(urlPath, { method = 'GET', body, headers = {} } = {}) {
    const requestHeaders = { ...headers };
    if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
    if (cookie) requestHeaders.Cookie = cookie;
    const response = await nativeFetch(`${baseUrl}${urlPath}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const setCookie of response.headers.getSetCookie ? response.headers.getSetCookie() : []) {
      const first = setCookie.split(';')[0];
      if (first.startsWith('sw_session=')) {
        const value = first.slice('sw_session='.length);
        cookie = value ? first : '';
      }
    }
    const raw = await response.text();
    let data = null;
    if ((response.headers.get('content-type') || '').includes('application/json')) {
      try { data = JSON.parse(raw); } catch { data = raw; }
    }
    return { status: response.status, data, headers: response.headers, text: raw };
  }
  return { request, getCookie: () => cookie };
}
