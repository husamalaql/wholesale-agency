import './styles.css';
import { getHealth } from './services/api.js';

const statusElement = document.querySelector('#system-status');

async function showServerStatus() {
  try {
    const health = await getHealth();
    statusElement.textContent = health.database === 'connected'
      ? 'الخادم متصل وقاعدة البيانات جاهزة.'
      : 'الخادم يعمل، لكن اتصال قاعدة البيانات غير متاح.';
  } catch {
    statusElement.textContent = 'تعذر الاتصال بالخادم. تحقق من تشغيل خدمات المشروع.';
  }
}

showServerStatus();
