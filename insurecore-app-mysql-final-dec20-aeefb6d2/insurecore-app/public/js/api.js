// Thin wrapper around fetch. Every screen talks to the server through this,
// so error handling and JSON parsing happen in exactly one place.
window.App = window.App || {};

App.api = {
    async get(path) {
        const response = await fetch(`/api${path}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر تحميل البيانات');
        return data;
    },

    async post(path, body) {
        const response = await fetch(`/api${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر تنفيذ العملية');
        return data;
    },

    async put(path, body) {
        const response = await fetch(`/api${path}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر حفظ التعديل');
        return data;
    },

    async del(path) {
        const response = await fetch(`/api${path}`, { method: 'DELETE' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر تنفيذ العملية');
        return data;
    },

    // Multipart upload (claim documents).
    async upload(path, formData) {
        const response = await fetch(`/api${path}`, { method: 'POST', body: formData });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر رفع الملف');
        return data;
    },
};
