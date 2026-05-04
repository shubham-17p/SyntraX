// media/main.js — SyntraX AI Coding Assistance v3
// by Shubham Patel

const vscode = acquireVsCodeApi();

window.addEventListener('load', () => {
    requestAnimationFrame(() => vscode.postMessage({ command: 'ready' }));
});

function send() {
    const el = document.getElementById('inp');
    const t  = el.value.trim();
    if (!t) return;
    el.value = '';
    resize(el);
    vscode.postMessage({ command: 'send', text: t });
}

function stop()      { vscode.postMessage({ command: 'stop' }); }
function clearChat() { vscode.postMessage({ command: 'clear' }); }

function showSetup() {
    document.getElementById('main').style.display  = 'none';
    document.getElementById('setup').style.display = 'flex';
}

function saveKey() {
    const k = document.getElementById('key-input').value.trim();
    if (!k) return;
    clearKeyError();
    vscode.postMessage({ command: 'setKey', key: k });
}

function setKeyLoading(val) {
    const btn = document.querySelector('.btn-activate');
    const inp = document.getElementById('key-input');
    if (val) {
        btn.textContent = 'Validating...';
        btn.disabled = true;
        btn.style.opacity = '0.7';
        inp.disabled = true;
    } else {
        btn.textContent = 'Activate';
        btn.disabled = false;
        btn.style.opacity = '1';
        inp.disabled = false;
    }
}

function showKeyError(msg) {
    setKeyLoading(false);
    let err = document.getElementById('key-error');
    if (!err) {
        err = document.createElement('div');
        err.id = 'key-error';
        err.style.cssText = 'color:#f48771;font-size:11px;margin-top:-4px;margin-bottom:6px;text-align:center;padding:5px 8px;background:rgba(190,17,0,0.12);border:1px solid rgba(190,17,0,0.3);border-radius:4px;';
        const btn = document.querySelector('.btn-activate');
        btn.parentNode.insertBefore(err, btn);
    }
    err.textContent = msg;
    document.getElementById('key-input').style.borderColor = '#be1100';
}

function clearKeyError() {
    const err = document.getElementById('key-error');
    if (err) err.remove();
    const inp = document.getElementById('key-input');
    if (inp) inp.style.borderColor = '';
}

// ── LIVE PROGRESS ─────────────────────────

let _progressContainer = null;
let _lastProgressEl    = null;

function getProgressContainer() {
    if (_progressContainer && _progressContainer.isConnected) return _progressContainer;
    const msgs = document.getElementById('msgs');
    const wrap = document.createElement('div');
    wrap.className = 'progress-group';
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;width:100%;';
    msgs.appendChild(wrap);
    msgs.scrollTop = msgs.scrollHeight;
    _progressContainer = wrap;
    return wrap;
}

function addProgressStep(text) {
    document.getElementById('welcome')?.remove();
    const container = getProgressContainer();
    if (_lastProgressEl) {
        _lastProgressEl.classList.remove('progress-active');
        _lastProgressEl.classList.add('progress-done');
        const spinner = _lastProgressEl.querySelector('.spinner');
        if (spinner) spinner.outerHTML = '<span class="progress-icon">&#10003;</span>';
    }
    const row = document.createElement('div');
    row.className = 'progress-msg progress-active';
    row.innerHTML = `<div class="spinner"></div><span class="progress-text">${esc(text)}</span>`;
    container.appendChild(row);
    _lastProgressEl = row;
    document.getElementById('msgs').scrollTop = document.getElementById('msgs').scrollHeight;
}

function finalizeProgress() {
    if (_lastProgressEl) {
        _lastProgressEl.classList.remove('progress-active');
        _lastProgressEl.classList.add('progress-done');
        const spinner = _lastProgressEl.querySelector('.spinner');
        if (spinner) spinner.outerHTML = '<span class="progress-icon">&#10003;</span>';
        _lastProgressEl = null;
    }
    _progressContainer = null;
}

// ── ADD MESSAGE ───────────────────────────

function addMsg(role, text) {
    document.getElementById('welcome')?.remove();

    if (role === 'system') {
        addProgressStep(text);
        return;
    }

    finalizeProgress();

    const msgs = document.getElementById('msgs');
    const row  = document.createElement('div');
    row.className = 'row ' + role;

    if (role === 'user') {
        row.innerHTML =
            `<div class="row-label" style="justify-content:flex-end"><div class="lbl-dot user"></div>You</div>` +
            `<div class="bubble">${esc(text)}</div>`;

    } else if (role === 'assistant') {
        const isScan = /SCAN REPORT/i.test(text);
        const isFix  = /FIX COMPLETE/i.test(text);
        row.innerHTML =
            `<div class="row-label"><div class="lbl-dot ai"></div>SyntraX</div>` +
            `<div class="bubble">${(isScan || isFix) ? renderReport(text) : md(text)}</div>`;

    } else if (role === 'error') {
        finalizeProgress();
        row.innerHTML = `<div class="bubble">${esc(text)}</div>`;
    }

    msgs.appendChild(row);
    msgs.scrollTop = msgs.scrollHeight;
}

// ── REPORT RENDERER ───────────────────────

function renderReport(raw) {
    const isFix = /FIX COMPLETE/i.test(raw);

    const get = (rx) => { const m = raw.match(rx); return m ? m[1].trim() : '0'; };
    const scanned   = get(/Files?\s*scanned[:\s]+(\d+)/i);
    const fixedNum  = isFix ? get(/Fixed[:\s]+(\d+)\s*files?/i) : null;
    const secCount  = parseInt(get(/Security[:\s]+(\d+)/i)) || 0;
    const bugCount  = parseInt(get(/Bugs?[:\s]+(\d+)/i)) || 0;
    const qualCount = parseInt(get(/Quality[:\s]+(\d+)/i)) || 0;
    const cssCount  = parseInt(get(/HTML\/CSS[:\s]+(\d+)/i)) || 0;

    // Parse "- filename.ext:42 -- description" lines
    const issueRe = /^[\-\*\u2022]\s+(.+?)(?::(\d+))?\s+(?:--|—{1,2}|-{2})\s+(.+)$/gm;
    const issues = [];
    let m;
    while ((m = issueRe.exec(raw)) !== null) {
        const parts = m[1].trim().split(/[\/\\]/);
        issues.push({ file: parts[parts.length - 1], line: m[2] || null, desc: m[3].trim() });
    }

    const byFile = {};
    for (const issue of issues) {
        if (!byFile[issue.file]) byFile[issue.file] = [];
        byFile[issue.file].push(issue);
    }

    function sev(desc) {
        const d = desc.toLowerCase();
        if (/xss|innerhtml|inject|eval|sql|secret|token|vulnerability|csrf/.test(d))
            return { cls: 'sev-error', label: 'SEC' };
        if (/bug|malform|broken|missing|incorrect|wrong|deprecat|invalid|console\.log|null|crash/.test(d))
            return { cls: 'sev-warn', label: 'BUG' };
        if (/quality|var |magic|duplicate|unused|naming|style/.test(d))
            return { cls: 'sev-quality', label: 'STYLE' };
        if (/html|css|tag|attr|class|selector|property/.test(d))
            return { cls: 'sev-html', label: 'HTML' };
        return { cls: 'sev-info', label: 'INFO' };
    }

    const totalIssues = secCount + bugCount + qualCount + cssCount;

    let h = `<div class="scan-report">`;

    // Header
    h += `<div class="report-header">${isFix ? 'FIX COMPLETE' : 'SCAN REPORT'}</div>`;

    // Summary row
    h += `<div class="report-summary"><div class="summary-pills">`;
    h += `<span class="pill pill-neutral">${scanned} file${scanned !== '1' ? 's' : ''} scanned</span>`;
    if (isFix && fixedNum !== null) h += `<span class="pill pill-ok">${fixedNum} fixed</span>`;
    if (secCount)  h += `<span class="pill pill-error">${secCount} security</span>`;
    if (bugCount)  h += `<span class="pill pill-warn">${bugCount} bug${bugCount !== 1 ? 's' : ''}</span>`;
    if (qualCount) h += `<span class="pill pill-muted">${qualCount} quality</span>`;
    if (cssCount)  h += `<span class="pill pill-html">${cssCount} html/css</span>`;
    if (totalIssues === 0) h += `<span class="pill pill-ok">No issues found</span>`;
    h += `</div></div>`;

    // Issue blocks grouped by file
    if (Object.keys(byFile).length > 0) {
        for (const [file, list] of Object.entries(byFile)) {
            h += `<div class="issue-block">`;
            h += `<div class="issue-file-header">`;
            h += `<span class="file-name">${x(file)}</span>`;
            h += `<span class="file-count">${list.length} issue${list.length !== 1 ? 's' : ''}</span>`;
            h += `</div><div class="issue-list">`;
            for (const issue of list) {
                const s = sev(issue.desc);
                h += `<div class="issue-row">`;
                h += `<div class="issue-line">${issue.line ? 'L' + issue.line : '-'}</div>`;
                h += `<div class="issue-sev ${s.cls}">${s.label}</div>`;
                h += `<div class="issue-desc">${x(issue.desc)}</div>`;
                h += `</div>`;
            }
            h += `</div></div>`;
        }
    } else if (totalIssues > 0) {
        // Fallback plain text if parsing failed
        const cleaned = raw.split('\n')
            .filter(l => l.trim() && !/^(SCAN REPORT|FIX COMPLETE|Files|Security|Bugs|Quality|HTML)/i.test(l.trim()))
            .join('\n').trim();
        if (cleaned) h += `<div class="report-plain">${esc(cleaned)}</div>`;
    }

    h += `</div>`;
    return h;
}

// ── MARKDOWN ──────────────────────────────

function md(text) {
    return text
        .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
        .replace(/```[\w]*\n([\s\S]*?)```/g, (_,c) => `<pre><code>${c.trim()}</code></pre>`)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/^### (.+)$/gm, '<strong style="display:block;margin:5px 0 2px;font-size:12.5px;color:#fff">$1</strong>')
        .replace(/^## (.+)$/gm,  '<strong style="display:block;margin:7px 0 3px;font-size:13px;color:#fff">$1</strong>')
        .replace(/\n/g, '<br>');
}

function esc(t) {
    return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
}
function x(t) {
    return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── RECEIVE FROM EXTENSION ────────────────

window.addEventListener('message', e => {
    const m = e.data;
    switch (m.command) {
        case 'apiStatus':
            if (m.hasKey) showMain(); else showSetupScreen();
            break;
        case 'keyValidating':
            setKeyLoading(true);
            break;
        case 'keyError':
            showKeyError(m.message);
            break;
        case 'keySet':
            setKeyLoading(false);
            clearKeyError();
            clearMsgs();
            showMain();
            break;
        case 'msg':
            addMsg(m.role, m.text);
            break;
        case 'thinking':
            document.getElementById('thinking').style.display = m.val ? 'flex' : 'none';
            break;
        case 'running':
            setRunning(m.val);
            if (!m.val) finalizeProgress();
            break;
        case 'cleared':
            _progressContainer = null;
            _lastProgressEl    = null;
            clearMsgs();
            break;
        case 'restore':
            requestAnimationFrame(() => {
                m.messages?.forEach(msg => addMsg(msg.role, msg.text));
            });
            break;
        case 'showSetup':
            showSetupScreen();
            break;
    }
});

// ── UI HELPERS ────────────────────────────

function showMain() {
    document.getElementById('setup').style.display = 'none';
    document.getElementById('main').style.display  = 'flex';
}
function showSetupScreen() {
    document.getElementById('setup').style.display = 'flex';
    document.getElementById('main').style.display  = 'none';
}
function setRunning(val) {
    document.getElementById('send-btn').style.display = val ? 'none' : 'flex';
    document.getElementById('stop-btn').style.display = val ? 'flex' : 'none';
    document.getElementById('inp').disabled = val;
    if (!val) document.getElementById('thinking').style.display = 'none';
}

function clearMsgs() {
    document.getElementById('msgs').innerHTML = welcomeHTML();
}

function welcomeHTML() {
    return `
    <div class="welcome" id="welcome">
      <svg class="w-eye" width="64" height="40" viewBox="0 0 56 40" fill="none">
        <polyline points="10,12 3,20 10,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="28" cy="20" rx="13" ry="8" stroke="#4fc3f7" stroke-width="1.5"/>
        <circle cx="28" cy="20" r="4.5" fill="#141414" stroke="#4fc3f7" stroke-width="1.3"/>
        <circle cx="28" cy="20" r="2.2" fill="#4fc3f7"/>
        <circle cx="26.2" cy="18.8" r="0.9" fill="white" opacity="0.5"/>
        <polyline points="46,12 53,20 46,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <div class="w-title">SyntraX</div>
      <div class="w-by">by Shubham Patel</div>
      <div class="w-cmds">
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">create calculator website inside tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">scan tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">fix index.html inside tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">delete tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-plain">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-text">or just ask anything...</span></div>
        </div>
      </div>
    </div>`;
}

function onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
}
function resize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 100) + 'px';
}



