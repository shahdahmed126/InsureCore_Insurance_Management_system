// The query library: every question the professor may ask, with its SQL and
// the live answer from this database.
App.screens.register({
    key: 'library',
    label: 'مكتبة الاستعلامات',
    title: 'مكتبة الاستعلامات',
    subtitle: 'سؤال جاهز لكل جدول وكل سؤال متوقع، مع SQL والنتيجة الحية',
    async load(view) {
        const data = await App.api.get('/library');
        // The catalogue itself is bilingual: each question and each answer line
        // carries an Arabic and an English version, and the screen shows the
        // one that belongs to the language the app is in.
        const english = () => App.i18n.lang === 'en';
        const domainNames = {
            parties: 'Parties', products: 'Products and their versions', requests: 'Insurance requests',
            approvals: 'Approvals', policies: 'Policies', claims: 'Claims', billing: 'Invoices and collection',
            documents: 'Documents and machine reading', organisation: 'Organisation and access',
            workflow: 'Tasks and workflow', audit: 'Audit log', service: 'Customer service', cross: 'Cross-cutting reports',
        };
        const domainLabel = (key) => (english() ? (domainNames[key] || key) : (data.domains[key] || key));
        const question = (q) => (english() ? q.en : q.ar);
        const answer = (q) => (english() ? (q.returnsEn || q.returns) : q.returns);

        view.innerHTML = `
            <div class="toolbar">
                <input id="lib-search" placeholder="ابحث بالسؤال أو الكود أو كلمة في SQL…" />
                <span class="spacer"></span>
                <span class="pill" id="lib-count">${english() ? data.count + ' queries' : data.count + ' استعلامًا'}</span>
            </div>
            <div class="lib-wrap">
                <aside class="lib-domains" id="lib-domains">
                    ${Object.entries(data.domains).map(([key, label]) => {
                        const count = data.queries.filter((q) => q.domain === key).length;
                        return `<button class="lib-domain" data-domain="${key}">${App.ui.esc(domainLabel(key))} <span class="pill">${count}</span></button>`;
                    }).join('')}
                </aside>
                <div class="lib-main">
                    <div id="lib-list">${renderList(data.queries)}</div>
                    <div id="lib-result" class="lib-result">
                        <div class="empty">${english() ? 'Choose a question to see its SQL and its live answer.' : 'اختر سؤالًا لعرض الـ SQL والنتيجة الحية.'}</div>
                    </div>
                </div>
            </div>`;

        function renderList(queries) {
            if (!queries.length) return `<div class="empty">${english() ? 'No matching question' : 'لا يوجد سؤال مطابق'}</div>`;
            // One question per row, in the language on screen. The catalogue
            // keeps both, so the same list reads whole in Arabic and in English.
            return queries.map((q) => `
                <button class="lib-item" data-id="${q.id}">
                    <span class="mono">${q.id}</span>
                    <span class="lib-q">${App.ui.esc(question(q))}</span>
                </button>`).join('');
        }

        function wireList() {
            view.querySelectorAll('.lib-item').forEach((button) => {
                button.onclick = () => showQuery(button.dataset.id);
            });
        }

        // Search matches the Arabic question, the English question, the code,
        // the domain name and the words inside the SQL, and it filters as you
        // type. The number of matches is always visible.
        function matches(query, text) {
            if (!text) return true;
            const needle = text.toLowerCase();
            const name = domainLabel(query.domain);
            return query.ar.includes(text)
                || query.en.toLowerCase().includes(needle)
                || query.id.toLowerCase().includes(needle)
                || name.toLowerCase().includes(needle)
                || query.domain.toLowerCase().includes(needle)
                || (query.sql || '').toLowerCase().includes(needle)
                || (query.returns || '').includes(text)
                || (query.returnsEn || '').toLowerCase().includes(needle);
        }

        function filter() {
            const text = view.querySelector('#lib-search').value.trim();
            const active = view.querySelector('.lib-domain.active')?.dataset.domain;
            const list = data.queries.filter((q) => (!active || q.domain === active) && matches(q, text));
            view.querySelector('#lib-count').textContent = text || active
                ? `${list.length} ${english() ? 'of' : 'من'} ${data.count}`
                : (english() ? `${data.count} queries` : `${data.count} استعلامًا`);
            view.querySelector('#lib-list').innerHTML = renderList(list);
            wireList();
            // Keep the open question in sight while filtering.
            const open = view.querySelector('.lib-item.open');
            if (open) open.scrollIntoView({ block: 'nearest' });
        }

        view.querySelector('#lib-search').oninput = filter;
        view.querySelectorAll('.lib-domain').forEach((button) => {
            button.onclick = () => {
                view.querySelectorAll('.lib-domain').forEach((b) => b.classList.remove('active'));
                button.classList.add('active');
                filter();
            };
        });

        async function showQuery(id) {
            view.querySelectorAll('.lib-item').forEach((button) => {
                button.classList.toggle('open', button.dataset.id === id);
            });
            const box = view.querySelector('#lib-result');
            box.innerHTML = `<div class="empty">${english() ? 'Running…' : 'جارٍ التنفيذ…'}</div>`;
            const result = await App.api.get(`/library/${id}/run`);
            const columns = result.columns || [];
            box.innerHTML = `
                <div class="card">
                    <h3>${App.ui.esc(result.id)} — ${App.ui.esc(english() ? result.en : result.ar)}</h3>
                    <pre class="sql-box" dir="ltr">${App.ui.esc(result.sql)}</pre>
                    <p class="muted">${App.ui.esc(english() ? (result.returnsEn || result.returns) : result.returns)} · ${result.rowCount} ${english() ? 'rows' : 'صفًا'} · ${result.elapsedMs} ${english() ? 'ms' : 'م.ث'}</p>
                    ${columns.length ? `<div class="table-wrap"><table><thead><tr>${columns.map((c) => `<th>${App.ui.esc(c)}</th>`).join('')}</tr></thead>
                        <tbody>${result.rows.map((row) => `<tr>${columns.map((c) => `<td>${App.ui.esc(row[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
                        : `<div class="empty">${english() ? 'No rows' : 'لا صفوف'}</div>`}
                </div>`;
        }

        wireList();
        filter();
    },
});
