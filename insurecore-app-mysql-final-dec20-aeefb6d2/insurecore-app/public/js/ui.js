// Small helpers that build DOM without a framework: every screen uses them,
// which is why the screen files stay short and readable.
window.App = window.App || {};

App.ui = {
    // Escape text that came from the database before it goes into innerHTML.
    esc(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    // A product carries an English name and an Arabic one; the row shows the
    // name that belongs to the language on screen.
    productName(row) {
        if (App.i18n && App.i18n.lang === 'ar' && row && row.ProductNameAr) return row.ProductNameAr;
        return (row && row.ProductName) || '';
    },


    // The database keeps its vocabulary in English and its dates in ISO. Both
    // are translated here, once, so no screen has to remember to do it.
    // Dates arrive in whatever shape the row was written in: ISO from MySQL,
    // m/d/yyyy from a few seeded rows, d-m-yyyy from others. They all leave
    // here as dd/mm/yyyy, so a screen never shows two shapes side by side.
    date(value) {
        if (value === null || value === undefined || value === '') return '—';
        const text = String(value).trim();
        const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
        const slash = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (slash) {
            const first = Number(slash[1]);
            const second = Number(slash[2]);
            const day = first > 12 ? first : (second > 12 ? second : second);
            const month = first > 12 ? second : (second > 12 ? first : first);
            return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${slash[3]}`;
        }
        const dash = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
        if (dash) return `${dash[1].padStart(2, '0')}/${dash[2].padStart(2, '0')}/${dash[3]}`;
        return text;
    },

    dateTime(value) {
        if (value === null || value === undefined || value === '') return '—';
        const text = String(value).trim();
        const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
        return match ? `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}` : App.ui.date(text);
    },

    statusWord(status) {
        const english = App.i18n && App.i18n.lang === 'en';
        return english ? String(status || '') : (App.ui.statusWords[status] || String(status || ''));
    },

    workflowWords: {
        'Request Review': 'مراجعة طلب',
        'Policy Issuance': 'إصدار وثيقة',
        'Claim Approval': 'اعتماد مطالبة',
        'High Value Claim': 'مطالبة عالية القيمة',
        'Endorsement Approval': 'اعتماد ملحق',
    },

    workflowWord(name) {
        const english = App.i18n && App.i18n.lang === 'en';
        return english ? String(name || '') : (App.ui.workflowWords[name] || String(name || ''));
    },

    commentWords: {
        'Amount above threshold': 'المبلغ أعلى من الحد المسموح',
        'Requires survey report': 'محتاج تقرير معاينة',
        'Documents incomplete': 'المستندات ناقصة',
        'Approved as submitted': 'معتمد كما هو مقدَّم',
        'Within delegated authority': 'داخل حدود الصلاحية المفوَّضة',
    },

    commentWord(text) {
        if (!text) return '—';
        const english = App.i18n && App.i18n.lang === 'en';
        return english ? String(text) : (App.ui.commentWords[text] || String(text));
    },

    // Report column names come from the SQL aliases. Arabic screens read them
    // as Arabic, and a name nobody translated still reads as separate words.
    columnWords: {
        ProductName: 'المنتج', Premium: 'الأقساط', Claims: 'المطالبات', LossPct: 'نسبة الخسارة',
        InvoiceID: 'الفاتورة', PartyName: 'الطرف', IssueDate: 'الإصدار', Balance: 'المتبقي',
        DaysOutstanding: 'أيام التأخر', AgeBucket: 'شريحة التأخر', PolicyID: 'الوثيقة',
        ExpiryDate: 'الانتهاء', DaysLeft: 'أيام متبقية', Contact: 'بيانات التواصل', Status: 'الحالة',
        Amount: 'المبلغ', SharePct: 'النسبة', Month: 'الشهر', Payments: 'المدفوعات',
        Collected: 'المحصّل', WorkflowName: 'المسار', Total: 'الإجمالي', Pending: 'معلّقة',
        Approved: 'معتمدة', Rejected: 'مرفوضة', Escalated: 'مصعّدة', RequestID: 'الطلب',
        ClaimID: 'المطالبة', RequestDate: 'التاريخ', Type: 'النوع', Count: 'العدد',
        PartyType: 'نوع الطرف', City: 'المدينة', Phone: 'الهاتف', Email: 'البريد',
        TotalPremium: 'إجمالي الأقساط', Net: 'الصافي', Expenses: 'المصروفات', Ratio: 'النسبة',
        CreatedAt: 'أُنشئ في', DecisionDate: 'القرار', Reviewer: 'المراجع',
        DaysSinceDecision: 'أيام منذ القرار', Name: 'الاسم', Value: 'القيمة', Currency: 'العملة',
    },

    columnWord(name) {
        const english = App.i18n && App.i18n.lang === 'en';
        if (english) return String(name || '');
        const known = App.ui.columnWords[name];
        if (known) return known;
        return String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2');
    },

    // A chart axis label in the language on screen, wrapped over two lines
    // instead of cut with an ellipsis.
    axisLabel(value, x, limit = 14) {
        const text = String(value === null || value === undefined ? '' : value);
        const words = text.split(/\s+/);
        const lines = [];
        let line = '';
        words.forEach((word) => {
            const next = line ? `${line} ${word}` : word;
            if (next.length > limit && line) { lines.push(line); line = word; } else { line = next; }
        });
        if (line) lines.push(line);
        const kept = lines.slice(0, 2);
        if (lines.length > 2) kept[1] = `${kept[1].slice(0, limit - 1)}…`;
        return kept.map((l, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : 13}">${App.ui.esc(l)}</tspan>`).join('');
    },

    money(value) {
        const number = Number(value || 0);
        return number.toLocaleString('en-US', { maximumFractionDigits: 2 });
    },

    // The database keeps its status values in English; the screen shows the
    // word for the language it is in, so a tag is never a raw code in Arabic.
    statusWords: {
        Active: 'سارية', Approved: 'معتمدة', Paid: 'مسددة', Cleared: 'محصّلة', Settled: 'مسوّاة',
        Converted: 'محوّلة', Done: 'منجزة', Completed: 'مكتملة', Rejected: 'مرفوضة',
        Cancelled: 'ملغاة', Failed: 'فاشلة', Void: 'ملغاة', Lapsed: 'منتهية بلا تجديد',
        Blocked: 'موقوفة', Pending: 'معلّقة', Submitted: 'مقدَّمة', UnderReview: 'قيد المراجعة',
        Issued: 'صادرة', PartiallyPaid: 'مسددة جزئيًا', Escalated: 'مصعّدة', InProgress: 'قيد التنفيذ',
        Open: 'مفتوحة', Draft: 'مسوّدة', Closed: 'مغلقة', New: 'جديدة', Overdue: 'متأخرة',
        Queued: 'في الانتظار', Running: 'قيد التشغيل', Suspended: 'موقوفة', Expired: 'منتهية',
        Withdrawn: 'مسحوبة', Renewed: 'مجدّدة', NotIssued: 'لم تُصدر', Partial: 'جزئية',
        Resolved: 'محلولة', Answered: 'مُجابة', Waiting: 'بانتظار العميل', Reopened: 'معاد فتحها',
        InReview: 'قيد المراجعة', Assigned: 'مُسندة', Deferred: 'مؤجّلة',
    },

    tag(status) {
        const good = ['Active', 'Approved', 'Paid', 'Cleared', 'Settled', 'Converted', 'Done', 'Completed'];
        const bad = ['Rejected', 'Cancelled', 'Failed', 'Void', 'Lapsed', 'Blocked'];
        const warn = ['Pending', 'Submitted', 'UnderReview', 'Issued', 'PartiallyPaid', 'Escalated', 'InProgress', 'Open'];
        const cls = good.includes(status) ? 'ok' : bad.includes(status) ? 'bad' : warn.includes(status) ? 'warn' : '';
        const english = App.i18n && App.i18n.lang === 'en';
        const label = english ? status : (App.ui.statusWords[status] || status);
        return `<span class="tag ${cls}" title="${App.ui.esc(status)}">${App.ui.esc(label)}</span>`;
    },

    // The life of a request, in the order it happens. The bar on the request
    // page reads the real Status column of that row; it is not decoration.
    lifecycle: [
        { key: 'Submitted', label: 'الطلب' },
        { key: 'UnderReview', label: 'المراجعة' },
        { key: 'Approved', label: 'الاعتماد' },
        { key: 'Converted', label: 'الوثيقة' },
    ],

    lifecycleIndex(status) {
        const order = { Submitted: 0, UnderReview: 1, Approved: 2, Converted: 3 };
        if (Object.prototype.hasOwnProperty.call(order, status)) return { index: order[status], stopped: false };
        // A rejected or withdrawn request stopped where it stopped; the bar says
        // so instead of pretending it is still moving.
        if (status === 'Rejected') return { index: 1, stopped: true };
        if (status === 'Withdrawn') return { index: 0, stopped: true };
        return { index: 0, stopped: false };
    },

    steps(status) {
        const { index, stopped } = App.ui.lifecycleIndex(status);
        const cells = App.ui.lifecycle.map((step, i) => {
            const cls = i < index ? 'done' : i === index ? (stopped ? 'now stop' : 'now') : 'next';
            const mark = i < index ? '✓' : (stopped && i === index ? '✕' : String(i + 1));
            return `<div class="step ${cls}"><i>${mark}</i><span>${step.label}</span></div>`;
        }).join('');
        return `<div class="steps">${cells}</div>`;
    },

    // A row that is here because a manager handed it across departments says so,
    // so nobody later reads it as this employee's own department work.
    exceptionBadge(row) {
        if (!row || !Number(row.IsException)) return '';
        const title = `${row.ExceptionGrantedBy || ''} · ${row.ExceptionReason || ''}`;
        return `<span class="tag exc" title="${App.ui.esc(title)}">استثناء مدير</span>`;
    },

    // The manager's dialog for handing one request or claim to one employee of
    // another department. It is the same dialog from the request page and from
    // the approvals queue, so the two routes cannot drift apart.
    async exceptionDialog({ kind, id, onDone }) {
        const english = App.i18n && App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);
        let users = [];
        try {
            users = await App.api.get('/organisation/users');
        } catch (error) {
            App.ui.toast(error.message, true);
            return;
        }
        App.ui.modal({
            title: word('منح استثناء قسم آخر', 'Grant a cross-department exception'),
            fields: [
                { name: 'employeeId', label: word('الموظف', 'Employee'), type: 'select',
                  options: [{ value: '', label: word('اختر موظفًا…', 'Choose an employee…') }]
                      .concat(users.map((u) => ({
                          value: u.UserID,
                          label: `${u.FullName} — ${u.DepartmentName || ''}`,
                      }))) },
                { name: 'reason', label: word('سبب الاستثناء', 'Reason'), type: 'textarea' },
            ],
            submitLabel: word('منح الاستثناء', 'Grant the exception'),
            onSave: async (body) => {
                const values = App.ui.formValues(body);
                if (!values.employeeId) throw new Error(word('اختر الموظف', 'Choose the employee'));
                if (!values.reason || values.reason.trim().length < 10) {
                    throw new Error(word('اكتب سببًا واضحًا (١٠ أحرف على الأقل)', 'Write a clear reason (10 characters at least)'));
                }
                const path = kind === 'claim' ? `/claims/${id}/exception` : `/requests/${id}/exception`;
                await App.api.post(path, { employeeId: Number(values.employeeId), reason: values.reason });
                App.ui.toast(word('مُنح الاستثناء وسُجّل في سجل التدقيق', 'Exception granted and written to the audit log'));
                if (onDone) onDone();
            },
        });
    },

    // Build a table from column definitions and rows.
    // Every list in the system is one table: same head, same hairlines, same
    // numbered pager under it. A filter re-renders the table, which puts the
    // reader back on the first page, because the old page number no longer
    // describes the rows on screen.
    table(columns, rows, emptyText = 'لا توجد بيانات', options = {}) {
        if (!rows || !rows.length) return `<div class="empty">${App.ui.esc(emptyText)}</div>`;
        const perPage = Number(options.perPage || 8);
        const pages = Math.max(1, Math.ceil(rows.length / perPage));
        const head = columns.map((c) => `<th>${App.ui.esc(c.label)}</th>`).join('');
        const body = rows.map((row, index) => {
            const cells = columns.map((c) => {
                const raw = row[c.key];
                const value = c.render ? c.render(row)
                    : (/Date$/.test(c.key || '') ? App.ui.date(raw) : App.ui.esc(raw));
                const cls = c.cls ? ` class="${c.cls}"` : '';
                return `<td${cls}>${value}</td>`;
            }).join('');
            return `<tr data-row="${index}"${index >= perPage ? ' style="display:none"' : ''}>${cells}</tr>`;
        }).join('');
        const pager = pages > 1 ? App.ui.pager(pages, 1) : '';
        return `<div class="table-wrap" data-pager data-page="1" data-per="${perPage}">
            <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
            ${pager}
        </div>`;
    },

    // Page numbers, kept short: the first two, the last two and the current
    // page, with a gap where the rest of them are.
    pager(pages, current) {
        const numbers = [];
        for (let page = 1; page <= pages; page += 1) {
            if (pages <= 9) { numbers.push(page); continue; }
            const near = Math.abs(page - current) <= 1;
            if (page <= 2 || page >= pages - 1 || near) numbers.push(page);
            else if (numbers[numbers.length - 1] !== '…') numbers.push('…');
        }
        return `<div class="pager">
            <button type="button" class="pg arrow" data-page-go="${Math.max(1, current - 1)}" ${current === 1 ? 'disabled' : ''} aria-label="السابق">‹</button>
            ${numbers.map((page) => (page === '…'
                ? '<span class="pg gap">…</span>'
                : `<button type="button" class="pg ${page === current ? 'on' : ''}" data-page-go="${page}">${page}</button>`)).join('')}
            <button type="button" class="pg arrow" data-page-go="${Math.min(pages, current + 1)}" ${current === pages ? 'disabled' : ''} aria-label="التالي">›</button>
        </div>`;
    },

    goPage(wrap, page) {
        const perPage = Number(wrap.dataset.per || 8);
        const rows = Array.from(wrap.querySelectorAll('tbody tr'));
        const pages = Math.max(1, Math.ceil(rows.length / perPage));
        const wanted = Math.min(Math.max(1, Number(page) || 1), pages);
        wrap.dataset.page = String(wanted);
        rows.forEach((row, index) => {
            row.style.display = (index >= (wanted - 1) * perPage && index < wanted * perPage) ? '' : 'none';
        });
        const bar = wrap.querySelector('.pager');
        if (bar) {
            bar.outerHTML = App.ui.pager(pages, wanted);
        }
    },

    toast(message, isError = false) {
        const box = document.getElementById('toast');
        box.textContent = message;
        box.className = `toast${isError ? ' bad' : ''}`;
        box.hidden = false;
        clearTimeout(App.ui._toastTimer);
        App.ui._toastTimer = setTimeout(() => { box.hidden = true; }, 4200);
    },

    // One reusable modal. `onSave` receives the form element.
    // One reusable modal. `fields` builds the usual labelled inputs; `html`
    // takes over the body when a form needs to change shape while it is open.
    modal({ title, fields = [], html = '', submitLabel = 'حفظ', onSave }) {
        const modal = document.getElementById('modal');
        const body = document.getElementById('modal-body');
        document.getElementById('modal-title').textContent = title;

        body.innerHTML = html || fields.map((field) => {
            const common = `id="f-${field.name}" name="${field.name}" ${field.required ? 'required' : ''}`;
            if (field.type === 'select') {
                const options = field.options.map((option) =>
                    `<option value="${App.ui.esc(option.value)}">${App.ui.esc(option.label)}</option>`).join('');
                return `<label class="field">${App.ui.esc(field.label)}<select ${common}>${options}</select></label>`;
            }
            if (field.type === 'textarea') {
                return `<label class="field">${App.ui.esc(field.label)}<textarea ${common}></textarea></label>`;
            }
            return `<label class="field">${App.ui.esc(field.label)}<input ${common} type="${field.type || 'text'}" /></label>`;
        }).join('');

        modal.hidden = false;
        if (fields.length) document.getElementById('f-' + fields[0].name)?.focus();

        const close = () => { modal.hidden = true; };
        document.getElementById('modal-close').onclick = close;
        document.getElementById('modal-cancel').onclick = close;
        document.getElementById('modal-save').onclick = async () => {
            const save = document.getElementById('modal-save');
            save.disabled = true;
            try {
                await onSave(body);
                close();
            } catch (error) {
                App.ui.toast(error.message, true);
            } finally {
                save.disabled = false;
            }
        };
        document.getElementById('modal-save').textContent = submitLabel;
    },

    // The chosen files, by field name. Empty inputs are left out, so a missing
    // paper is simply absent and the server can name it.
    files(container) {
        const chosen = {};
        container.querySelectorAll('input[type="file"]').forEach((input) => {
            if (input.files && input.files[0]) chosen[input.name] = input.files[0];
        });
        return chosen;
    },

    formValues(container) {
        const values = {};
        container.querySelectorAll('input, select, textarea').forEach((input) => {
            values[input.name] = input.value.trim();
        });
        return values;
    },
};

/* ===========================================================================
   Building blocks for the redesigned screens: a KPI tile and three charts
   drawn as plain SVG. No chart library is added, so the page keeps loading
   from the project folder alone and every shape can be read in the source.
   =========================================================================== */

// One small line drawing per tile, in the same stroke style as the sidebar.
App.ui.glyphs = {
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    chevron: '<path d="M14 6l-6 6 6 6"/>',
    parties: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M17 11a2.5 2.5 0 1 0 0-5"/>',
    policies: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    claims: '<path d="M4 17l5-5 3 3 4-6 4 4"/><path d="M4 20h16"/>',
    requests: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h6M10 16h6"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>',
    pending: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    done: '<path d="M9 12l2 2 4-5"/><circle cx="12" cy="12" r="8"/>',
    chart: '<path d="M4 20V6M4 20h16"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="10" width="3" height="7"/>',
    docs: '<path d="M4 4h9l3 3v13H4z"/><path d="M13 4v3h3"/><path d="M7 11h6M7 14h4"/>',
};

App.ui.glyph = function glyph(name) {
    const path = App.ui.glyphs[name] || App.ui.glyphs.chart;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                 stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
};

// A KPI tile: the number, what it counts, and a tinted icon on the far side.
App.ui.kpi = function kpi({ label, value, sub, icon = 'chart', tone = '' }) {
    return `<div class="card kpi ${tone ? 'tone-' + tone : ''}">
        <span class="kpi-ico">${App.ui.glyph(icon)}</span>
        <b>${value}</b>
        <h3>${App.ui.esc(label)}</h3>
        ${sub ? `<span>${App.ui.esc(sub)}</span>` : ''}
    </div>`;
};

// A palette that stays readable in both themes.
App.ui.colors = ['#0f8078', '#149c8f', '#3fb6a4', '#7fcabf', '#c9a45c', '#b06a4a', '#5b7f96', '#8f8fc0'];

// A label under a bar is cut to what fits, with the whole of it in the tooltip.
App.ui.shortLabel = function shortLabel(value, limit = 12) {
    const text = String(value === null || value === undefined ? '' : value);
    return App.ui.esc(text.length > limit ? text.slice(0, limit - 1) + '…' : text);
};

App.ui.shortNumber = function shortNumber(value) {
    const n = Number(value || 0);
    if (Math.abs(n) >= 1000000) return (n / 1000000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M';
    if (Math.abs(n) >= 10000) return (n / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'K';
    return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
};

// Bars: one column per row, with the value written above it.
App.ui.chartBars = function chartBars(items, options = {}) {
    const rows = (items || []).filter((row) => row && row.label !== undefined);
    if (!rows.length) return `<div class="chart-empty">${App.ui.esc(options.empty || 'لا توجد بيانات')}</div>`;
    const height = options.height || 190;
    const padTop = 22, padBottom = 30;
    const width = 640;
    const inner = height - padTop - padBottom;
    const max = Math.max(...rows.map((row) => Number(row.value) || 0), 1);
    const slot = width / rows.length;
    const barWidth = Math.min(46, slot * 0.56);

    const bars = rows.map((row, index) => {
        const value = Number(row.value) || 0;
        const h = Math.max(2, (value / max) * inner);
        const x = slot * index + (slot - barWidth) / 2;
        const y = padTop + inner - h;
        const label = App.ui.esc(String(row.label));
        return `<g>
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${h.toFixed(1)}"
                  rx="6" fill="url(#barGrad)"><title>${label}: ${App.ui.money(value)}</title></rect>
            <text x="${(slot * index + slot / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle"
                  class="chart-axis">${App.ui.shortNumber(value)}</text>
            <text x="${(slot * index + slot / 2).toFixed(1)}" y="${height - 24}" text-anchor="middle"
                  class="chart-axis">${App.ui.axisLabel(row.label, (slot * index + slot / 2).toFixed(1))}</text>
        </g>`;
    }).join('');

    const grid = [0, 0.25, 0.5, 0.75, 1].map((part) => {
        const y = padTop + inner - part * inner;
        return `<line x1="0" y1="${y.toFixed(1)}" x2="${width}" y2="${y.toFixed(1)}" opacity="${part === 0 ? 1 : .55}"/>`;
    }).join('');

    return `<div class="chart"><svg viewBox="0 0 ${width} ${height}" role="img">
        <defs><linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#3fb6a4"/><stop offset="1" stop-color="#0f8078"/>
        </linearGradient></defs>
        <g class="chart-grid">${grid}</g>${bars}
    </svg></div>`;
};

// A donut with its legend: the share of each part of a whole.
App.ui.chartDonut = function chartDonut(items, options = {}) {
    const rows = (items || []).filter((row) => row && Number(row.value) > 0);
    const total = rows.reduce((sum, row) => sum + Number(row.value), 0);
    if (!rows.length || !total) return `<div class="chart-empty">${App.ui.esc(options.empty || 'لا توجد بيانات')}</div>`;
    const size = 156, stroke = 22, radius = (size - stroke) / 2, around = 2 * Math.PI * radius;
    let offset = 0;
    const arcs = rows.map((row, index) => {
        const part = Number(row.value) / total;
        const dash = part * around;
        const arc = `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none"
            stroke="${App.ui.colors[index % App.ui.colors.length]}" stroke-width="${stroke}"
            stroke-dasharray="${dash.toFixed(2)} ${(around - dash).toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}"
            transform="rotate(-90 ${size / 2} ${size / 2})">
            <title>${App.ui.esc(String(row.label))}: ${Math.round(part * 100)}%</title></circle>`;
        offset += dash;
        return arc;
    }).join('');
    const legend = rows.map((row, index) => `<div>
        <i style="background:${App.ui.colors[index % App.ui.colors.length]}"></i>
        <span>${App.ui.esc(String(row.label))}</span>
        <b>${Number(row.value).toLocaleString('en-US')}</b>
    </div>`).join('');
    return `<div class="donut-wrap">
        <svg viewBox="0 0 ${size} ${size}" role="img">
            ${arcs}
            <text x="${size / 2}" y="${size / 2 - 2}" text-anchor="middle" class="donut-center">${App.ui.shortNumber(total)}</text>
            <text x="${size / 2}" y="${size / 2 + 16}" text-anchor="middle" class="donut-center-sub">${App.ui.esc(options.center || 'الإجمالي')}</text>
        </svg>
        <div class="donut-legend">${legend}</div>
    </div>`;
};

// A line with the area under it, for a value that moves along a list of
// months or days.
App.ui.chartLine = function chartLine(items, options = {}) {
    const rows = (items || []).filter((row) => row && row.label !== undefined);
    if (rows.length < 2) return `<div class="chart-empty">${App.ui.esc(options.empty || 'لا توجد بيانات')}</div>`;
    const width = 640, height = options.height || 200;
    const padTop = 16, padBottom = 30, padSide = 6;
    const inner = height - padTop - padBottom;
    const values = rows.map((row) => Number(row.value) || 0);
    const max = Math.max(...values, 1);
    const stepX = (width - padSide * 2) / (rows.length - 1);
    const points = values.map((value, index) => ({
        x: padSide + stepX * index,
        y: padTop + inner - (value / max) * inner,
        value,
        label: rows[index].label,
    }));
    const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    const area = `${line} L${points[points.length - 1].x.toFixed(1)} ${(padTop + inner).toFixed(1)} L${points[0].x.toFixed(1)} ${(padTop + inner).toFixed(1)} Z`;
    const dots = points.map((point) => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3.5"
        fill="#0f8078" stroke="var(--surface)" stroke-width="2"><title>${App.ui.esc(String(point.label))}: ${App.ui.money(point.value)}</title></circle>`).join('');
    const labels = points.map((point, index) => (rows.length > 8 && index % 2 ? '' :
        `<text x="${point.x.toFixed(1)}" y="${height - 9}" text-anchor="middle" class="chart-axis">${App.ui.esc(String(point.label))}</text>`)).join('');
    const grid = [0, 0.5, 1].map((part) => {
        const y = padTop + inner - part * inner;
        return `<line x1="0" y1="${y.toFixed(1)}" x2="${width}" y2="${y.toFixed(1)}" opacity=".55"/>`;
    }).join('');
    return `<div class="chart"><svg viewBox="0 0 ${width} ${height}" role="img">
        <defs><linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#149c8f" stop-opacity=".32"/>
            <stop offset="1" stop-color="#149c8f" stop-opacity="0"/>
        </linearGradient></defs>
        <g class="chart-grid">${grid}</g>
        <path d="${area}" fill="url(#lineGrad)"/>
        <path d="${line}" fill="none" stroke="#0f8078" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}${labels}
    </svg></div>`;
};

// A page click is the same on every screen, so it is listened for once here.
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page-go]');
    if (!button) return;
    const wrap = button.closest('[data-pager]');
    if (!wrap) return;
    event.preventDefault();
    App.ui.goPage(wrap, Number(button.dataset.pageGo));
});

// A horizontal bar chart: the label gets a whole line of its own beside the bar,
// so a long product name is never cut or stacked on top of the next one.
App.ui.chartBarsH = function chartBarsH(rows, options = {}) {
    if (!rows || !rows.length) return `<div class="empty">${App.ui.esc(options.empty || 'لا توجد بيانات')}</div>`;
    const max = Math.max(...rows.map((row) => Number(row.value) || 0), 1);
    return `<div class="bars-h">${rows.map((row, index) => {
        const value = Number(row.value) || 0;
        const width = Math.max(2, (value / max) * 100);
        return `<div class="bar-row">
            <span class="bar-label" title="${App.ui.esc(row.label)}">${App.ui.esc(row.label)}</span>
            <span class="bar-track"><span class="bar-fill" style="width:${width.toFixed(1)}%;background:${App.ui.colors[index % App.ui.colors.length]}"></span></span>
            <b class="bar-value mono">${App.ui.money(value)}</b>
        </div>`;
    }).join('')}</div>`;
};

// A request number is a door: everywhere it is printed it opens the request.
App.ui.requestLink = function requestLink(id, prefix = '#') {
    if (id === null || id === undefined || id === '') return '—';
    return `<a class="link mono" href="#request/${id}">${prefix}${id}</a>`;
};
