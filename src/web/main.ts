import './style.css';
import { mountPhoneView } from './phone/phone.js';
import { mountTvView } from './tv/tv.js';

const PHONE_PATH = /^\/j\/[^/]+\/?$/;

const root = document.getElementById('app');
if (root !== null) {
  if (PHONE_PATH.test(window.location.pathname)) {
    mountPhoneView(root);
  } else {
    mountTvView(root);
  }
}
