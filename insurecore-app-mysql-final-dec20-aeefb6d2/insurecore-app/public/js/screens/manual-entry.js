// إدخال يدوي — a customer walks in with a paper, and the employee turns it into
// a policy without leaving this screen.
//
// Three steps, one page: the customer, the policy (with the paper beside the
// fields, and what the reading step made of it), then a review and one save.
// The screen draws only what the server offers it: the products of the
// employee's own department, and the columns PolicyDetails already has. Every
// value it sends is checked again on the server before anything is written.
const word = (ar, en) => (App.i18n && App.i18n.lang === 'en' ? en : ar);

function todayIso() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
}

// The end date the review shows, worked out the same way the server does it
// (clamped to the last day of the month) so the two never disagree.
function addMonths(isoDate, months) {
    const [year, month, day] = String(isoDate || todayIso()).split('-').map(Number);
    const target = new Date(year, month - 1 + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day || 1, lastDay));
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const d = String(target.getDate()).padStart(2, '0');
    return `${target.getFullYear()}-${m}-${d}`;
}

App.screens.register({
    key: 'manual-entry',
    label: 'إدخال يدوي',
    title: 'إدخال يدوي',
    subtitle: 'ورقة العميل تدخل النظام وثيقةً: بيانات، مراجعة، حفظ',
    async load(view) {
        const options = await App.api.get('/manual-entry/options');

        // What the employee has typed so far. Every step reads from here and
        // writes back to it, so moving between steps never loses a field.
        const state = {
            step: 1,
            options,
            party: { name: '', type: 'Individual', phone: '', email: '', address: '' },
            productId: options.products.length ? String(options.products[0].ProductID) : '',
            startDate: todayIso(),
            durationMonths: 12,
            details: {},     // PolicyDetails column -> value
            confidence: {},  // column -> how sure the reading step was
            extraLines: [],  // free lines with no column of their own
            notes: '',
            paper: null,
            saved: null,
        };

        // ---- the three steps, as the same bar the request page uses --------
        function stepBar() {
            const labels = [word('بيانات العميل', 'Customer'), word('بيانات الوثيقة', 'Policy'), word('المراجعة والحفظ', 'Review and save')];
            const cells = labels.map((label, index) => {
                const number = index + 1;
                const cls = number < state.step ? 'done' : number === state.step ? 'now' : 'next';
                const mark = number < state.step ? '✓' : String(number);
                return `<div class="step ${cls}"><i>${mark}</i><span>${label}</span></div>`;
            }).join('');
            return `<div class="steps">${cells}</div>`;
        }

        // ---- reading the form back into the state --------------------------
        function collect() {
            view.querySelectorAll('[data-party]').forEach((input) => {
                state.party[input.dataset.party] = input.value.trim();
            });
            view.querySelectorAll('[data-detail]').forEach((input) => {
                state.details[input.dataset.detail] = input.value.trim();
            });
            view.querySelectorAll('[data-line]').forEach((input) => {
                const line = state.extraLines[Number(input.dataset.line)];
                if (line) line[input.dataset.k] = input.value;
            });
            const notes = view.querySelector('#notes');
            if (notes) state.notes = notes.value;
            const product = view.querySelector('#product');
            if (product) state.productId = product.value;
            const start = view.querySelector('#start');
            if (start) state.startDate = start.value;
            const duration = view.querySelector('#duration');
            if (duration) state.durationMonths = Number(duration.value) || 12;
        }

        // ---- step 1: the customer ------------------------------------------
        function stepCustomer() {
            const field = (name, label, type, extra = '') => `
                <label class="field">${App.ui.esc(label)}
                    <input data-party="${name}" type="${type}" value="${App.ui.esc(state.party[name])}" ${extra} />
                </label>`;
            return `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('بيانات العميل', 'Customer data')}</h3>
                        <span class="pill">${word('الخطوة ١ من ٣', 'Step 1 of 3')}</span>
                    </div>
                    <p class="muted small">${word('العميل اللي جاي بالورقة. النظام ينشئ له طرفًا ووسيلة تواصل وعنوانًا، زي شاشة الأطراف بالظبط.',
                        'The customer who walked in with the paper. The system creates the party, a contact and an address, exactly as the parties screen does.')}</p>
                    <div class="grid2">
                        <div>
                            ${field('name', word('اسم العميل', 'Customer name'), 'text', 'maxlength="150"')}
                            <label class="field" style="margin-top:10px">${word('النوع', 'Type')}
                                <select data-party="type">
                                    ${[['Individual', word('فرد', 'Individual')], ['Corporate', word('شركة', 'Corporate')],
                                       ['Broker', word('وسيط', 'Broker')], ['Agent', word('وكيل', 'Agent')]]
                                        .map(([value, label]) => `<option value="${value}" ${state.party.type === value ? 'selected' : ''}>${label}</option>`).join('')}
                                </select>
                            </label>
                        </div>
                        <div>
                            ${field('phone', word('الهاتف', 'Phone'), 'tel', 'maxlength="30"')}
                            <div style="margin-top:10px">${field('email', word('البريد الإلكتروني', 'Email'), 'email', 'maxlength="160"')}</div>
                        </div>
                    </div>
                    <div style="margin-top:10px">
                        <label class="field">${word('العنوان', 'Address')}
                            <textarea data-party="address" maxlength="255">${App.ui.esc(state.party.address)}</textarea>
                        </label>
                    </div>
                </div>`;
        }

        // ---- step 2: the policy, with the paper beside the fields ----------
        function detailInput(field) {
            const value = state.details[field.key] === undefined ? '' : state.details[field.key];
            const confidence = state.confidence[field.key];
            const type = field.type === 'date' ? 'date'
                : (field.type === 'number' || field.type === 'money') ? 'number'
                    : 'text';
            const step = field.type === 'money' ? '0.01' : field.type === 'number' ? '0.0001' : '';
            const hint = field.type === 'currency' ? 'maxlength="3" placeholder="EGP"' : '';
            const badge = confidence === undefined || confidence === null ? ''
                : `<span class="tag ${confidence >= 85 ? 'ok' : 'warn'}" title="${word('ثقة القراءة', 'Reading confidence')}">${word('قراءة', 'read')} ${confidence}%</span>`;
            return `<label class="field">${App.ui.esc(word(field.ar, field.en))} ${badge}
                <input data-detail="${field.key}" type="${type}" ${step ? `step="${step}"` : ''} ${hint}
                       value="${App.ui.esc(value)}" />
            </label>`;
        }

        function groupCard(group) {
            const fields = state.options.fields.filter((field) => field.group === group.key);
            if (!fields.length) return '';
            return `
                <div class="card">
                    <h3>${App.ui.esc(word(group.ar, group.en))}</h3>
                    <div class="grid2">${fields.map((field) => `<div>${detailInput(field)}</div>`).join('')}</div>
                </div>`;
        }

        // ---- the paper: what was uploaded and what was read off it ---------
        function ocrTag(paper) {
            const ocr = paper.OCR || {};
            if (ocr.status === 'Succeeded') {
                return `<span class="tag ok">${word('مقروء', 'Read')} ${Number(ocr.confidence)}%</span>`;
            }
            if (ocr.status === 'Failed') return `<span class="tag bad">${word('تعذّرت القراءة', 'Could not read')}</span>`;
            return `<span class="tag warn">${App.ui.esc(ocr.status || '')}</span>`;
        }

        function suggestions() {
            const found = (state.paper && state.paper.fields) || [];
            if (!found.length) return '';
            const rows = found.map((entry) => {
                const field = state.options.fields.find((item) => item.key === entry.key);
                const label = field ? word(field.ar, field.en) : entry.label;
                const current = String(state.details[entry.key] === undefined ? '' : state.details[entry.key]);
                const same = current === String(entry.value);
                return `<tr>
                    <td>${App.ui.esc(label)}</td>
                    <td class="mono">${App.ui.esc(entry.value)}</td>
                    <td><span class="tag ${entry.confidence >= 85 ? 'ok' : 'warn'}">${entry.confidence}%</span></td>
                    <td>${same
                        ? `<span class="tag ok">${word('مطابق', 'Matches')}</span>`
                        : `<button class="btn small" data-apply="${entry.key}" data-value="${App.ui.esc(entry.value)}">${word('استخدم', 'Use it')}</button>`}</td>
                </tr>`;
            }).join('');
            return `
                <div class="card-head" style="margin-top:12px">
                    <h3>${word('ما قرأه النظام من الورقة', 'What the system read from the paper')}</h3>
                    <span class="pill">${found.length}</span>
                </div>
                <div class="table-wrap"><table><thead><tr>
                    <th>${word('الحقل', 'Field')}</th><th>${word('القيمة المقروءة', 'Value read')}</th>
                    <th>${word('الثقة', 'Confidence')}</th><th></th>
                </tr></thead><tbody>${rows}</tbody></table></div>`;
        }

        function paperCard() {
            const paper = state.paper;
            const body = paper ? `
                <div class="ocr-head">
                    <b>${App.ui.esc(paper.originalName || '')}</b>
                    ${ocrTag(paper)}
                    <span class="muted mono">${word('مستند', 'Document')} ${paper.DocumentID}</span>
                    <a class="link small" href="${App.ui.esc(paper.FilePath)}" target="_blank" rel="noopener">${word('فتح الملف', 'Open the file')}</a>
                </div>
                ${paper.text
                    ? `<pre class="ocr-text" dir="auto">${App.ui.esc(paper.text)}</pre>`
                    : `<p class="muted small">${App.ui.esc((paper.OCR && paper.OCR.message) || word('لم يُقرأ نص من هذا الملف.', 'No text could be read from this file.'))}</p>`}
                ${suggestions()}` : `
                <p class="muted small">${word('ارفع صورة أو PDF لورقة العميل، والنظام يقرأها ويعرض نصها هنا جانب الحقول — تراجع الأرقام قبل الحفظ.',
                    'Upload a photo or a PDF of the customer paper. The system reads it and shows its text here beside the fields, so you can check the numbers before saving.')}</p>`;

            return `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('الورقة والقراءة الآلية', 'The paper and the reading')}</h3>
                        <label class="file-pick">
                            <input type="file" id="paper" accept=".pdf,.png,.jpg,.jpeg" />
                            <span>${paper ? word('استبدال الورقة', 'Replace the paper') : word('اختيار ملف', 'Choose file')}</span>
                        </label>
                    </div>
                    <p class="muted small" id="paper-state"></p>
                    ${body}
                </div>`;
        }

        // ---- step 2: the policy --------------------------------------------
        function stepPolicy() {
            if (!state.options.products.length) {
                return `<div class="card"><div class="empty">${word('لا توجد منتجات لقسمك — الإدخال اليدوي يفتح منتجات القسم فقط.',
                    'No products for your department — manual entry offers your department products only.')}</div></div>`;
            }
            const productOptions = state.options.products.map((product) => {
                const label = word(product.ProductNameAr || product.ProductName, product.ProductName);
                const chosen = String(product.ProductID) === String(state.productId) ? 'selected' : '';
                return `<option value="${product.ProductID}" ${chosen}>${App.ui.esc(label)} — ${App.ui.esc(product.DepartmentName)}</option>`;
            }).join('');

            const lines = state.extraLines.length ? state.extraLines.map((line, index) => `
                <tr>
                    <td><input data-line="${index}" data-k="label" value="${App.ui.esc(line.label || '')}" placeholder="${word('اسم السطر', 'Line name')}" /></td>
                    <td><input data-line="${index}" data-k="value" value="${App.ui.esc(line.value || '')}" placeholder="${word('القيمة', 'Value')}" /></td>
                    <td><button class="btn small" data-remove-line="${index}">${word('حذف', 'Remove')}</button></td>
                </tr>`).join('') : '';

            return `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('الوثيقة', 'The policy')}</h3>
                        <span class="pill">${word('الخطوة ٢ من ٣', 'Step 2 of 3')}</span>
                    </div>
                    <div class="grid2">
                        <label class="field">${word('المنتج', 'Product')}
                            <select id="product">${productOptions}</select>
                        </label>
                        <label class="field">${word('تاريخ البداية', 'Start date')}
                            <input id="start" type="date" value="${App.ui.esc(state.startDate)}" />
                        </label>
                        <label class="field">${word('المدة (بالشهور)', 'Duration (months)')}
                            <input id="duration" type="number" min="1" max="120" step="1" value="${Number(state.durationMonths) || 12}" />
                        </label>
                        <div class="field">${word('تاريخ الانتهاء', 'End date')}
                            <b class="mono">${App.ui.date(addMonths(state.startDate, Number(state.durationMonths) || 12))}</b>
                        </div>
                    </div>
                    <p class="muted small">${state.options.isManager
                        ? word('أنت مدير: كل منتجات الشركة متاحة.', 'You are a manager: every product is available.')
                        : word(`أنت ترى منتجات قسم ${state.options.departmentName || ''} فقط.`, `You see the products of ${state.options.departmentName || 'your department'} only.`)}</p>
                </div>

                <div class="grid2">
                    <div>
                        ${state.options.groups.map(groupCard).join('')}

                        <div class="card">
                            <div class="card-head">
                                <h3>${word('أسطر إضافية بلا عمود', 'Extra lines with no column')}</h3>
                                <button class="btn small" id="add-line">${word('أضف سطرًا', 'Add a line')}</button>
                            </div>
                            <p class="muted small">${word('أي قيمة على الورقة مالهاش عمود في الجداول (رقم الاتفاقية، رقم الملف، نسبة العمولة، مبلغ العمولة، ضريبة العمولة، BRE) تكتبها هنا وتُحفظ في ملاحظات الطلب.',
                                'Any value on the paper with no column of its own (agreement number, file number, commission rate, commission amount, commission tax, BRE) is typed here and kept in the request notes.')}</p>
                            ${lines ? `<div class="table-wrap"><table><tbody>${lines}</tbody></table></div>` : ''}
                        </div>

                        <div class="card">
                            <h3>${word('ملاحظات', 'Notes')}</h3>
                            <label class="field">
                                <textarea id="notes" maxlength="500" placeholder="${word('أي ملاحظة على الطلب', 'Anything worth noting on the request')}">${App.ui.esc(state.notes)}</textarea>
                            </label>
                        </div>
                    </div>
                    <div>${paperCard()}</div>
                </div>`;
        }

        // ---- step 3: review, then one save ---------------------------------
        // The invoice is written for the total premium, or the net, or the base
        // — the same order the server uses, so the review shows the real amount.
        function premiumPreview() {
            for (const key of ['TotalPremium', 'NetPremium', 'BasePremium']) {
                const value = Number(String(state.details[key] === undefined ? '' : state.details[key]).replace(/,/g, ''));
                if (Number.isFinite(value) && value > 0) return Math.round(value * 100) / 100;
            }
            return null;
        }

        function filledFields() {
            return state.options.fields.filter((field) => {
                const value = state.details[field.key];
                return value !== undefined && value !== null && String(value).trim() !== '';
            });
        }

        function stepReview() {
            const product = state.options.products.find((item) => String(item.ProductID) === String(state.productId));
            const premium = premiumPreview();
            const lines = state.extraLines.filter((line) => (line.label || '').trim() || (line.value || '').trim());
            const fields = filledFields();

            const typeWords = {
                Individual: word('فرد', 'Individual'), Corporate: word('شركة', 'Corporate'),
                Broker: word('وسيط', 'Broker'), Agent: word('وكيل', 'Agent'),
            };
            // The phone and the email keep Latin order inside the Arabic page,
            // otherwise the leading "+" flips the groups of the number.
            const customer = [
                [word('الاسم', 'Name'), App.ui.esc(state.party.name || '—')],
                [word('النوع', 'Type'), App.ui.esc(typeWords[state.party.type] || state.party.type)],
                [word('الهاتف', 'Phone'), `<b class="mono" dir="ltr">${App.ui.esc(state.party.phone || '—')}</b>`],
                [word('البريد', 'Email'), `<b class="mono" dir="ltr">${App.ui.esc(state.party.email || '—')}</b>`],
                [word('العنوان', 'Address'), App.ui.esc(state.party.address || '—')],
            ].map(([key, value]) => `<div><span>${App.ui.esc(key)}</span><b>${value}</b></div>`).join('');

            const policy = [
                [word('المنتج', 'Product'), product ? word(product.ProductNameAr || product.ProductName, product.ProductName) : '—'],
                [word('القسم', 'Department'), product ? product.DepartmentName : '—'],
                [word('البداية', 'Start'), App.ui.date(state.startDate)],
                [word('المدة', 'Duration'), `${Number(state.durationMonths) || 12} ${word('شهرًا', 'months')}`],
                [word('الانتهاء', 'End'), App.ui.date(addMonths(state.startDate, Number(state.durationMonths) || 12))],
                [word('مبلغ الفاتورة', 'Invoice amount'), premium ? App.ui.money(premium) : word('غير محدد', 'not set')],
            ].map(([key, value]) => `<div><span>${App.ui.esc(key)}</span><b>${App.ui.esc(value)}</b></div>`).join('');

            return `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('المراجعة قبل الحفظ', 'Review before saving')}</h3>
                        <span class="pill">${word('الخطوة ٣ من ٣', 'Step 3 of 3')}</span>
                    </div>
                    <p class="muted small">${word('الحفظ ينشئ الطلب ويعتمده ويحوّله إلى وثيقة، ويكتب الفاتورة — كله في خطوة واحدة.',
                        'Saving creates the request, approves it, converts it to a policy and writes the invoice, all in one step.')}</p>
                    ${premium ? '' : `<div class="err" style="margin-bottom:10px">${word('لا يوجد قسط بعد: أدخل إجمالي القسط أو القسط الصافي، ومنه تُكتب الفاتورة.',
                        'No premium yet: enter the total or net premium, and the invoice is written from it.')}</div>`}
                </div>

                <div class="grid2">
                    <div class="card"><h3>${word('بيانات العميل', 'Customer data')}</h3><div class="kv">${customer}</div></div>
                    <div class="card"><h3>${word('الوثيقة', 'The policy')}</h3><div class="kv">${policy}</div></div>
                </div>

                <div class="card">
                    <div class="card-head">
                        <h3>${word('بيانات الوثيقة كما ستُحفظ', 'Policy data as it will be saved')}</h3>
                        <span class="pill">${fields.length}</span>
                    </div>
                    ${App.ui.table([
                        { label: word('الحقل', 'Field'), render: (field) => App.ui.esc(word(field.ar, field.en)) },
                        { label: word('القيمة', 'Value'), render: (field) => `<b class="mono">${App.ui.esc(state.details[field.key])}</b>` },
                        { label: word('من الورقة', 'From the paper'), render: (field) => (state.confidence[field.key] === undefined
                            ? '—' : `<span class="tag warn">${state.confidence[field.key]}%</span>`) },
                    ], fields, word('لم تُملأ أي حقول — الوثيقة ستُحفظ بالبيانات الأساسية فقط', 'No fields filled — the policy will be saved with the basic data only'))}
                </div>

                <div class="card">
                    <h3>${word('الأسطر الإضافية والملاحظات', 'Extra lines and notes')}</h3>
                    ${lines.length ? `<div class="table-wrap"><table><tbody>${lines.map((line) =>
                        `<tr><td>${App.ui.esc(line.label || '—')}</td><td class="mono">${App.ui.esc(line.value || '—')}</td></tr>`).join('')}</tbody></table></div>` : ''}
                    ${state.notes ? `<p>${App.ui.esc(state.notes)}</p>` : ''}
                    ${!lines.length && !state.notes ? `<div class="empty">${word('لا أسطر إضافية ولا ملاحظات', 'No extra lines and no notes')}</div>` : ''}
                </div>

                <div class="card">
                    <h3>${word('الورقة', 'The paper')}</h3>
                    ${state.paper
                        ? `<p>${App.ui.esc(state.paper.originalName || '')} ${ocrTag(state.paper)}
                              <span class="muted small">${word('تُحفظ الورقة مع الطلب', 'The paper is filed with the request')}</span></p>`
                        : `<p class="muted">${word('بدون ورقة — الحفظ يسجّل أن البيانات كُتبت بلا مسح.', 'No paper — the save records that the data was typed without a scan.')}</p>`}
                </div>`;
        }

        // ---- what the employee sees after a successful save ----------------
        function savedCard() {
            const result = state.saved;
            const kv = [
                [word('العميل', 'Customer'), result.PartyName],
                [word('الطلب', 'Request'), App.ui.requestLink(result.RequestID)],
                [word('الوثيقة', 'Policy'), `#${result.PolicyID}`],
                [word('المنتج', 'Product'), word(result.ProductNameAr || result.ProductName, result.ProductName)],
                [word('البداية', 'Start'), App.ui.date(result.IssueDate)],
                [word('الانتهاء', 'End'), App.ui.date(result.ExpiryDate)],
                [word('الفاتورة', 'Invoice'), App.ui.money(result.InvoiceAmount)],
            ].map(([key, value]) => `<div><span>${App.ui.esc(key)}</span><b>${App.ui.esc(value)}</b></div>`).join('');

            return `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('تم إنشاء الوثيقة', 'The policy was created')}</h3>
                        ${App.ui.tag('Active')}
                    </div>
                    <div class="kv">${kv}</div>
                    <div class="toolbar" style="margin-top:14px">
                        <a class="btn" href="#request/${result.RequestID}">${word('صفحة الطلب', 'The request page')}</a>
                        <a class="btn" href="#policy-print/${result.PolicyID}">${word('طباعة الوثيقة', 'Print the policy')}</a>
                        <button class="btn primary" id="again">${word('إدخال ورقة أخرى', 'Enter another paper')}</button>
                    </div>
                </div>`;
        }

        // ---- painting and wiring -------------------------------------------
        function paint() {
            if (state.saved) {
                view.innerHTML = savedCard();
                const again = view.querySelector('#again');
                if (again) again.onclick = () => {
                    state.saved = null;
                    state.step = 1;
                    state.party = { name: '', type: 'Individual', phone: '', email: '', address: '' };
                    state.details = {};
                    state.confidence = {};
                    state.extraLines = [];
                    state.notes = '';
                    state.paper = null;
                    state.startDate = todayIso();
                    paint();
                };
                return;
            }

            const canGoBack = state.step > 1;
            const nextLabel = state.step < 3 ? word('التالي', 'Next') : word('حفظ واعتماد الوثيقة', 'Save and issue the policy');
            view.innerHTML = `
                <div class="toolbar">
                    <button class="btn" id="prev" ${canGoBack ? '' : 'disabled'}>${word('السابق', 'Back')}</button>
                    <button class="btn primary" id="next">${nextLabel}</button>
                    <span class="spacer"></span>
                    <span class="pill">${state.options.products.length} ${word('منتجًا', 'products')}</span>
                </div>
                ${stepBar()}
                ${state.step === 1 ? stepCustomer() : state.step === 2 ? stepPolicy() : stepReview()}`;

            wire();
        }

        function wire() {
            const prev = view.querySelector('#prev');
            if (prev) prev.onclick = () => { collect(); state.step = Math.max(1, state.step - 1); paint(); };

            const next = view.querySelector('#next');
            if (next) next.onclick = () => onNext(next);

            const addLine = view.querySelector('#add-line');
            if (addLine) addLine.onclick = () => { collect(); state.extraLines.push({ label: '', value: '' }); paint(); };

            view.querySelectorAll('[data-remove-line]').forEach((button) => {
                button.onclick = () => {
                    collect();
                    state.extraLines.splice(Number(button.dataset.removeLine), 1);
                    paint();
                };
            });

            // A value the reading found can be dropped into its field in one click.
            view.querySelectorAll('[data-apply]').forEach((button) => {
                button.onclick = () => {
                    const key = button.dataset.apply;
                    const found = ((state.paper && state.paper.fields) || []).find((entry) => entry.key === key);
                    collect();
                    state.details[key] = button.dataset.value;
                    state.confidence[key] = found ? found.confidence : null;
                    paint();
                };
            });

            const paper = view.querySelector('#paper');
            if (paper) paper.onchange = () => uploadPaper(paper);
        }

        async function uploadPaper(input) {
            const file = input.files && input.files[0];
            if (!file) return;
            collect();
            const status = view.querySelector('#paper-state');
            if (status) status.textContent = word('جارٍ رفع الورقة وقراءتها…', 'Uploading the paper and reading it…');

            const form = new FormData();
            form.append('file', file);
            try {
                const result = await App.api.upload('/manual-entry/ocr', form);
                state.paper = result;
                // Only empty fields are filled from the reading: what the
                // employee typed stays, and a different reading is offered as a
                // suggestion to apply, never applied over their work.
                let filled = 0;
                (result.fields || []).forEach((entry) => {
                    const current = String(state.details[entry.key] === undefined ? '' : state.details[entry.key]).trim();
                    const value = entry.value === null || entry.value === undefined ? '' : String(entry.value).trim();
                    if (!current && value) {
                        state.details[entry.key] = value;
                        state.confidence[entry.key] = entry.confidence;
                        filled++;
                    }
                });
                paint();
                const succeeded = result.OCR && result.OCR.status === 'Succeeded';
                App.ui.toast(succeeded
                    ? word(`قُرئت الورقة بثقة ${Number(result.OCR.confidence)}%، وامتلأ ${filled} حقلًا من النص`,
                        `Paper read at ${Number(result.OCR.confidence)}% confidence, ${filled} fields filled from the text`)
                    : word('رُفعت الورقة لكن لم يُقرأ منها نص', 'The paper was uploaded but no text could be read'), !succeeded);
            } catch (error) {
                if (status) status.textContent = '';
                App.ui.toast(error.message, true);
            }
        }

        async function onNext(button) {
            collect();

            if (state.step === 1) {
                if (!state.party.name) return App.ui.toast(word('اكتب اسم العميل أولًا', 'Write the customer name first'), true);
                state.step = 2;
                paint();
                return;
            }

            if (state.step === 2) {
                if (!state.productId) return App.ui.toast(word('اختر المنتج', 'Choose the product'), true);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(state.startDate)) {
                    return App.ui.toast(word('اكتب تاريخ بداية الوثيقة', 'Write the policy start date'), true);
                }
                state.step = 3;
                paint();
                return;
            }

            if (!premiumPreview()) {
                return App.ui.toast(word('أدخل إجمالي القسط (أو القسط الصافي) — منه تُكتب الفاتورة',
                    'Enter the total (or net) premium — the invoice is written from it'), true);
            }

            button.disabled = true;
            try {
                state.saved = await App.api.post('/manual-entry', {
                    party: state.party,
                    productId: Number(state.productId),
                    startDate: state.startDate,
                    durationMonths: Number(state.durationMonths) || 12,
                    details: state.details,
                    extraLines: state.extraLines,
                    notes: state.notes,
                    documentId: state.paper ? state.paper.DocumentID : null,
                });
                paint();
                App.ui.toast(word(`تم إنشاء الوثيقة رقم ${state.saved.PolicyID} وفاتورة بمبلغ ${App.ui.money(state.saved.InvoiceAmount)}`,
                    `Policy ${state.saved.PolicyID} created with an invoice of ${App.ui.money(state.saved.InvoiceAmount)}`));
            } catch (error) {
                button.disabled = false;
                App.ui.toast(error.message, true);
            }
        }

        paint();
    },
});
