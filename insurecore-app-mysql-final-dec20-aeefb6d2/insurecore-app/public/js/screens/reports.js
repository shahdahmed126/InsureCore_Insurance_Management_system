// Reports: six analytical queries. The SQL that runs is shown under the table,
// so the numbers on screen can be traced back to the statement. A report whose
// rows are a label and a number is also drawn as bars, so the shape of the
// answer is visible before reading a single row.
App.screens.register({
    key: 'reports',
    label: 'التقارير',
    title: 'التقارير',
    subtitle: 'استعلامات تحليلية على نفس قاعدة البيانات',
    async load(view) {
        const list = await App.api.get('/reports');
        const english = () => App.i18n.lang === 'en';
        const titleOf = (report) => (english() ? (report.titleEn || report.title) : report.title);
        const word = (ar, en) => (english() ? en : ar);

        // Which column is the name and which is the number, read from the rows
        // themselves: the first column that is not a number names the bar, the
        // first number after it is the bar's length.
        function chartFor(rows) {
            if (!rows || !rows.length || rows.length > 24) return '';
            const keys = Object.keys(rows[0]);
            const isNumber = (key) => rows.every((row) => row[key] !== null && row[key] !== ''
                && !Number.isNaN(Number(row[key])));
            const labelKey = keys.find((key) => !isNumber(key));
            const valueKey = keys.find((key) => key !== labelKey && isNumber(key));
            if (!labelKey || !valueKey) return '';
            const items = rows.map((row) => ({ label: row[labelKey], value: Number(row[valueKey]) }));
            if (!items.some((item) => item.value > 0)) return '';
            return `<div class="card" style="margin-bottom:16px">
                <div class="card-head">
                    <h3>${word('رسم بياني', 'Chart')} · ${App.ui.esc(App.ui.columnWord(valueKey))}</h3>
                    <span class="pill">${items.length}</span>
                </div>
                ${App.ui.chartBarsH(items)}
            </div>`;
        }

        async function run(key) {
            const report = await App.api.get(`/reports/${key}`);
            const columns = Object.keys(report.rows[0] || {}).map((name) => ({ label: App.ui.columnWord(name), key: name, cls: 'mono' }));
            view.querySelector('#report-body').innerHTML = `
                <div class="card-head">
                    <h3>${App.ui.esc(titleOf(report))}</h3>
                    <span class="pill">${report.rows.length} ${word('صفًا', 'rows')}</span>
                </div>
                ${chartFor(report.rows)}
                ${App.ui.table(columns, report.rows)}
                <details style="margin-top:14px">
                    <summary class="tag plain" style="cursor:pointer">${word('عرض استعلام SQL', 'Show the SQL')}</summary>
                    <pre class="sql-box" style="margin-top:10px">${App.ui.esc(report.sql)}</pre>
                </details>`;
            view.querySelectorAll('[data-report]').forEach((button) => {
                button.classList.toggle('active', button.dataset.report === key);
            });
        }

        view.innerHTML = `
            <div class="tabs">
                ${list.map((report) => `<button class="tab" data-report="${report.key}">${App.ui.esc(titleOf(report))}</button>`).join('')}
            </div>
            <div id="report-body"></div>`;

        view.querySelectorAll('[data-report]').forEach((button) => {
            button.onclick = () => run(button.dataset.report).catch((error) => App.ui.toast(error.message, true));
        });
        await run(list[0].key);
    },
});
