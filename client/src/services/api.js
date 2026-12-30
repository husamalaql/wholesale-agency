export async function getHealth() {
  const response = await fetch('/api/health', {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error('تعذر الحصول على حالة الخادم.');
  }

  return response.json();
}
