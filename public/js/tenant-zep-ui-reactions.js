// public/js/tenant-zep-ui-reactions.js — local message reactions (no server sync v0.1)
const REACTS = ['❤️', '👍', '✔️', '👏', '🙏'];

/**
 * Attach reaction UI handlers to chat messages container.
 */
export function initZepChatReactions() {
    const box = document.getElementById('chat-messages');
    if (!box) {
        return;
    }
    box.addEventListener('click', (e) => {
        const bubble = e.target.closest('.message-text, .chat-message');
        if (!bubble) {
            return;
        }
        const msg = bubble.closest('.chat-message') || bubble;
        if (!msg || msg.classList.contains('system-message')) {
            return;
        }
        if (e.target.closest('.quick-reacts')) {
            return;
        }
        togglePicker(msg);
    });
}

/**
 * @param {HTMLElement} msgEl
 */
function togglePicker(msgEl) {
    let picker = msgEl.querySelector('.quick-reacts');
    if (picker) {
        picker.remove();
        return;
    }
    document.querySelectorAll('.quick-reacts').forEach((p) => p.remove());
    picker = document.createElement('div');
    picker.className = 'quick-reacts';
    REACTS.forEach((emoji) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = emoji;
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            addReaction(msgEl, emoji);
            picker.remove();
        });
        picker.appendChild(btn);
    });
    msgEl.appendChild(picker);
}

/**
 * @param {HTMLElement} msgEl
 * @param {string} emoji
 */
function addReaction(msgEl, emoji) {
    let row = msgEl.querySelector('.reacts');
    if (!row) {
        row = document.createElement('div');
        row.className = 'reacts';
        msgEl.appendChild(row);
    }
    let btn = [...row.querySelectorAll('button')].find((b) => b.textContent.startsWith(emoji));
    if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'on';
        btn.innerHTML = `${emoji} <span>1</span>`;
        row.appendChild(btn);
        return;
    }
    const span = btn.querySelector('span');
    const n = Number(span?.textContent || '0') + 1;
    if (span) {
        span.textContent = String(n);
    }
}