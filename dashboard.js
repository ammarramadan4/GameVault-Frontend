document.addEventListener('DOMContentLoaded', () => {
  const userId = localStorage.getItem('gv_userId') || 1;
  const grid = document.querySelector('.game-grid');
  const sidebar = document.querySelector('.sidebar');
  const searchInput = document.querySelector('.search-bar input');
  const heading = document.querySelector('main h2, .main-content h2, h2');

  if (!grid) return;

  let currentDeals = [];
  let currentQuery = '';
  let currentPage = 0;
  let totalPages = 1;

  const style = document.createElement('style');
  style.textContent = `
    .game-card { cursor: pointer; transition: transform 0.15s ease, box-shadow 0.15s ease; }
    .game-card:hover { transform: translateY(-4px); box-shadow: 0 8px 20px rgba(0,0,0,0.4); }
    .regular-price { color: #f8fafc; font-weight: 700; font-size: 1.05rem; }
    .gv-pagination { display: flex; justify-content: center; align-items: center; gap: 14px; margin: 24px 0 12px; padding: 12px; }
    .gv-page-btn { padding: 8px 16px; border-radius: 8px; border: 1px solid #475569; background: #1e293b; color: #f1f5f9; font-weight: 600; cursor: pointer; }
    .gv-page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .gv-page-btn:not(:disabled):hover { background: #334155; }
    .gv-modal-backdrop { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.78); z-index: 9999; align-items: center; justify-content: center; padding: 16px; }
    .gv-modal-backdrop.open { display: flex; }
    .gv-modal { background: #1e222d; color: #f1f5f9; border: 1px solid #334155; border-radius: 12px; max-width: 420px; width: 100%; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.6); font-family: inherit; }
    .gv-modal img { width: 100%; height: 190px; object-fit: cover; display: block; background: #0f172a; }
    .gv-modal-body { padding: 20px; }
    .gv-modal-body h3 { margin: 0 0 8px; font-size: 1.25rem; }
    .gv-price-box { display: flex; justify-content: space-between; align-items: center; background: #0f172a; padding: 12px 14px; border-radius: 8px; margin: 14px 0; }
    .gv-field label { display: block; font-size: 0.85rem; color: #94a3b8; margin-bottom: 6px; }
    .gv-field input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #fff; font-size: 1rem; }
    .gv-modal-actions { display: flex; gap: 10px; margin-top: 18px; }
    .gv-btn { flex: 1; padding: 10px 14px; border: none; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 0.95rem; }
    .gv-btn-primary { background: #3b82f6; color: #fff; }
    .gv-btn-primary:hover { background: #2563eb; }
    .gv-btn-secondary { background: #334155; color: #e2e8f0; }
  `;
  document.head.appendChild(style);

  const paginationBar = document.createElement('div');
  paginationBar.className = 'gv-pagination';
  grid.parentNode.insertBefore(paginationBar, grid.nextSibling);

  const modalBackdrop = document.createElement('div');
  modalBackdrop.className = 'gv-modal-backdrop';
  modalBackdrop.innerHTML = `
    <div class="gv-modal" role="dialog" aria-modal="true">
      <img id="gv-modal-img" src="" alt="Game cover">
      <div class="gv-modal-body">
        <h3 id="gv-modal-title">Game Title</h3>
        <div class="gv-price-box">
          <span style="color:#94a3b8;">Current Live Price:</span>
          <strong id="gv-modal-price" style="font-size:1.2rem;">$0.00</strong>
        </div>
        <div class="gv-field">
          <label for="gv-target-price">Target Price ($) — Email alert when price is &le; this amount:</label>
          <input type="number" id="gv-target-price" step="0.01" min="0" placeholder="e.g. 14.99">
        </div>
        <div class="gv-modal-actions">
          <button type="button" class="gv-btn gv-btn-secondary" id="gv-modal-cancel">Cancel</button>
          <button type="button" class="gv-btn gv-btn-primary" id="gv-modal-save">Add to Backlog</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modalBackdrop);

  let selectedDeal = null;

  function openGameModal(idx) {
    selectedDeal = currentDeals[idx];
    if (!selectedDeal) return;
    const imgEl = document.getElementById('gv-modal-img');
    imgEl.src = selectedDeal.image || selectedDeal.thumb;
    imgEl.onerror = () => { imgEl.src = selectedDeal.thumb || ''; };
    document.getElementById('gv-modal-title').textContent = selectedDeal.title;
    const modalPrice = document.getElementById('gv-modal-price');
    modalPrice.textContent = `$${Number(selectedDeal.salePrice).toFixed(2)}`;
    modalPrice.style.color = selectedDeal.recentDiscount ? '#22c55e' : '#f8fafc';
    document.getElementById('gv-target-price').value = '';
    modalBackdrop.classList.add('open');
  }

  function closeGameModal() {
    modalBackdrop.classList.remove('open');
    selectedDeal = null;
  }

  document.getElementById('gv-modal-cancel').addEventListener('click', closeGameModal);
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeGameModal(); });

  document.getElementById('gv-modal-save').addEventListener('click', async () => {
    if (!selectedDeal) return;
    const targetVal = document.getElementById('gv-target-price').value.trim();
    const btn = document.getElementById('gv-modal-save');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          gameId: selectedDeal.gameID,
          title: selectedDeal.title,
          salePrice: selectedDeal.salePrice,
          normalPrice: selectedDeal.normalPrice,
          thumb: selectedDeal.image || selectedDeal.thumb,
          targetPrice: targetVal === '' ? null : parseFloat(targetVal)
        })
      });
      const out = await res.json();
      closeGameModal();
      await loadBacklog();
      if (out.alertsSent > 0) {
        alert('Added to backlog! Current price is at or below your target price — email alert sent!');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Add to Backlog';
    }
  });

  async function loadBacklog() {
    if (!sidebar) return;
    const res = await fetch(`/api/watchlist/${userId}`);
    const items = await res.json();
    sidebar.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h3 style="margin:0;">MY BACKLOG</h3>
        <button id="gv-check-alerts" style="padding:4px 8px;font-size:0.75rem;cursor:pointer;border-radius:6px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;">Sync Prices</button>
      </div>
    ` + (items.length ? items.map(i => `
      <div class="backlog-item" style="display:flex;gap:10px;align-items:center;">
        ${i.thumb ? `<img src="${i.thumb}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:6px;flex-shrink:0;">` : ''}
        <div class="backlog-info" style="flex:1;min-width:0;">
          <h4 style="margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${i.title}</h4>
          <p style="margin:0;font-size:0.82rem;">
            Live: <strong>$${Number(i.sale_price).toFixed(2)}</strong>
            ${i.target_price !== null ? ` &bull; Target: <span style="color:#38bdf8;">$${Number(i.target_price).toFixed(2)}</span>` : ''}
            ${i.alert_sent ? ' <span style="color:#22c55e;">(Emailed)</span>' : ''}
          </p>
        </div>
        <button onclick="removeBacklog(${i.id})" title="Remove" style="cursor:pointer;background:transparent;border:none;color:#f87171;font-weight:bold;font-size:1rem;">&times;</button>
      </div>`).join('') : '<p style="color:var(--text-muted);font-size:0.9rem;">Click any game card to add it to your backlog & set a price alert.</p>');

    document.getElementById('gv-check-alerts').addEventListener('click', async () => {
      const r = await fetch(`/api/watchlist/check-alerts/${userId}`, { method: 'POST' });
      const d = await r.json();
      await loadBacklog();
      alert(d.alertsSent > 0 ? `Prices synced and sent ${d.alertsSent} price-drop email alert(s)!` : 'All backlog prices synced with live API.');
    });
  }

  window.removeBacklog = async (id) => {
    await fetch(`/api/watchlist/${id}`, { method: 'DELETE' });
    loadBacklog();
  };

  function renderPagination(hasNext) {
    paginationBar.innerHTML = `
      <button type="button" class="gv-page-btn" id="gv-prev-page" ${currentPage <= 0 ? 'disabled' : ''}>&larr; Previous 20</button>
      <span style="color:#cbd5e1;font-weight:600;">Page ${currentPage + 1} of ${totalPages} (20 per page)</span>
      <button type="button" class="gv-page-btn" id="gv-next-page" ${!hasNext ? 'disabled' : ''}>Next 20 &rarr;</button>
    `;
    document.getElementById('gv-prev-page').addEventListener('click', () => {
      if (currentPage > 0) searchGames(currentQuery, currentPage - 1, true);
    });
    document.getElementById('gv-next-page').addEventListener('click', () => {
      if (hasNext) searchGames(currentQuery, currentPage + 1, true);
    });
  }

  async function searchGames(q = '', page = 0, scrollTop = false) {
    currentQuery = q;
    currentPage = page;
    if (heading) heading.textContent = q ? `Search Results for "${q}"` : 'All Live Game Deals';
    grid.innerHTML = '<p style="color:#94a3b8;padding:12px;">Loading live deals...</p>';

    const res = await fetch(`/api/games/search?q=${encodeURIComponent(q)}&page=${page}`);
    const data = await res.json();
    currentDeals = data.deals || [];
    totalPages = data.totalPages || 1;

    grid.innerHTML = currentDeals.map((d, idx) => {
      const pct = Math.round(Number(d.savings || 0));
      const showDiscount = Boolean(d.recentDiscount);
      const priceHtml = showDiscount
        ? `<span style="text-decoration: line-through; color: #94a3b8;">$${Number(d.normalPrice).toFixed(2)}</span>
           <span class="current-price" style="color: #22c55e;">$${Number(d.salePrice).toFixed(2)}</span>`
        : `<span class="regular-price">$${Number(d.salePrice).toFixed(2)}</span>`;

      return `
        <div class="game-card" data-idx="${idx}">
          ${showDiscount ? `<span class="discount-badge">-${pct}%</span>` : ''}
          <div class="game-card-header" style="padding:0;overflow:hidden;height:140px;background:#0f172a;">
            <img src="${d.image || d.thumb}" onerror="this.onerror=null;this.src='${d.thumb || ''}'" alt="${d.title.replace(/"/g, '&quot;')}" style="width:100%;height:100%;object-fit:cover;display:block;">
          </div>
          <div class="game-details">
            <h4>${d.title}</h4>
            <div class="price-row">${priceHtml}</div>
            <button type="button" class="open-modal-btn" data-idx="${idx}" style="margin-top:10px;width:100%;padding:8px;cursor:pointer;border-radius:6px;border:none;background:#3b82f6;color:#fff;font-weight:600;">Track / Add to Backlog</button>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('.game-card').forEach(card => {
      card.addEventListener('click', () => openGameModal(Number(card.dataset.idx)));
    });

    renderPagination(Boolean(data.hasNext));
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (searchInput) {
    searchInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') searchGames(searchInput.value, 0, true);
    });
  }

  loadBacklog();
  searchGames('', 0, false);

  setInterval(() => {
    searchGames(currentQuery, currentPage, false);
    loadBacklog();
  }, 60000);
});
