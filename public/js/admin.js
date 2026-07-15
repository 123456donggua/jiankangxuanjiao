/**
 * admin.js - ICU 宣教系统管理后台逻辑
 */
(function() {
  'use strict';

  const API_BASE = '/api';
  // 管理员令牌 — 首次使用时弹出提示设置
  const ADMIN_TOKEN = localStorage.getItem('icu_admin_token') || promptForToken();

  let records = [];
  let deleteTargetId = null;

  function promptForToken() {
    const token = prompt('请输入管理员密码：');
    if (token) {
      localStorage.setItem('icu_admin_token', token);
    }
    return token;
  }

  function authHeaders() {
    return ADMIN_TOKEN ? { 'X-Admin-Token': ADMIN_TOKEN } : {};
  }

  // ========== DOM ==========
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const recordsList = $('#records-list');
  const recordsCount = $('#records-count');
  const statTotal = $('#stat-total');
  const statToday = $('#stat-today');
  const statThisWeek = $('#stat-this-week');

  const deleteModal = $('#delete-modal');
  const deleteRecordInfo = $('#delete-record-info');
  const deleteConfirmInput = $('#delete-confirm-input');
  const confirmDeleteBtn = $('#confirm-delete-btn');

  const detailModal = $('#detail-modal');
  const detailBody = $('#detail-body');

  const searchInput = $('#search-input');

  // ========== Toast ==========
  function showToast(message, type = 'success') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 400);
    }, 3000);
  }

  // ========== 日期格式化 ==========
  function formatDate(isoStr) {
    const d = new Date(isoStr);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function isToday(isoStr) {
    const d = new Date(isoStr);
    const now = new Date();
    return d.getFullYear() === now.getFullYear()
      && d.getMonth() === now.getMonth()
      && d.getDate() === now.getDate();
  }

  function isThisWeek(isoStr) {
    const d = new Date(isoStr);
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    return d >= startOfWeek;
  }

  // ========== 加载数据 ==========
  async function loadRecords() {
    try {
      const res = await fetch(`${API_BASE}/records`, { headers: authHeaders() });

      if (res.status === 401) {
        showToast('认证失败，请刷新页面重新输入密码', 'error');
        localStorage.removeItem('icu_admin_token');
        return;
      }

      const data = await res.json();

      if (!data.success) {
        showToast('加载记录失败', 'error');
        return;
      }

      records = data.records || [];
      renderRecords();
      updateStats();
    } catch (err) {
      console.error('[管理后台] 加载失败:', err);
      showToast('网络错误，加载失败', 'error');
    }
  }

  // ========== 更新统计 ==========
  function updateStats() {
    statTotal.textContent = records.length;

    const todayCount = records.filter(r => isToday(r.createTime)).length;
    statToday.textContent = todayCount;

    const weekCount = records.filter(r => isThisWeek(r.createTime)).length;
    statThisWeek.textContent = weekCount;
  }

  // ========== 安全创建DOM ==========
  function createRecordCard(record) {
    const card = document.createElement('div');
    card.className = 'record-card';

    const left = document.createElement('div');
    left.className = 'record-card-left';

    const dot = document.createElement('div');
    dot.className = 'record-status-dot';

    const info = document.createElement('div');
    info.className = 'record-info';

    const idEl = document.createElement('div');
    idEl.className = 'record-id';
    idEl.textContent = record.id;

    const meta = document.createElement('div');
    meta.className = 'record-meta';

    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatDate(record.createTime);

    const labelSpan = document.createElement('span');
    labelSpan.className = 'label';
    labelSpan.textContent = '家属关系：';

    const relSpan = document.createElement('span');
    relSpan.textContent = record.familyMemberName || '未知';

    meta.appendChild(timeSpan);
    meta.appendChild(labelSpan);
    meta.appendChild(relSpan);

    info.appendChild(idEl);
    info.appendChild(meta);

    left.appendChild(dot);
    left.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'record-actions';
    actions.addEventListener('click', (e) => e.stopPropagation());

    // 详情按钮
    const detailBtn = document.createElement('button');
    detailBtn.className = 'btn btn-detail btn-sm';
    detailBtn.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 3a7 7 0 100 14 7 7 0 000-14zM10 7v4M10 13v.01"/></svg> 详情';
    detailBtn.addEventListener('click', () => viewDetail(record.id));

    // 下载按钮
    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'btn btn-download btn-sm';
    downloadBtn.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 17h12M10 3v10m-4-4l4 4 4-4"/></svg> 下载';
    downloadBtn.addEventListener('click', () => downloadRecord(record.id));

    // 删除按钮
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'btn btn-delete btn-sm';
    deleteBtn.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h14M8 4V3a1 1 0 011-1h2a1 1 0 011 1v1M5 4v12a2 2 0 002 2h6a2 2 0 002-2V4"/></svg> 删除';
    deleteBtn.addEventListener('click', () => showDeleteModal(record.id));

    actions.appendChild(detailBtn);
    actions.appendChild(downloadBtn);
    actions.appendChild(deleteBtn);

    card.appendChild(left);
    card.appendChild(actions);

    card.addEventListener('click', () => viewDetail(record.id));

    return card;
  }

  // ========== 渲染记录列表 ==========
  function renderRecords(filteredList) {
    const list = filteredList || records;
    recordsCount.textContent = list.length;

    recordsList.innerHTML = '';

    if (list.length === 0) {
      recordsList.innerHTML = `
        <div class="records-empty">
          <svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M28 8H12a4 4 0 00-4 4v24a4 4 0 004 4h24a4 4 0 004-4V20l-8-12z"/>
            <path d="M20 28l4 4 8-8"/>
          </svg>
          <p>暂无提交记录</p>
        </div>
      `;
      return;
    }

    list.forEach(record => {
      recordsList.appendChild(createRecordCard(record));
    });
  }

  // ========== 搜索过滤 ==========
  window.filterRecords = function() {
    const query = searchInput.value.trim().toLowerCase();
    if (!query) {
      renderRecords();
      return;
    }
    const filtered = records.filter(r =>
      r.id.toLowerCase().includes(query) ||
      (r.familyMemberName || '').toLowerCase().includes(query)
    );
    renderRecords(filtered);
  };

  // ========== 下载 ==========
  window.downloadRecord = function(id) {
    // 使用 fetch 带认证头部下载
    fetch(`${API_BASE}/download/${id}`, { headers: authHeaders() })
      .then(res => {
        if (!res.ok) throw new Error('下载失败');
        return res.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${id}.json`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(err => showToast('下载失败: ' + err.message, 'error'));
  };

  window.downloadAll = function() {
    if (records.length === 0) {
      showToast('没有可下载的记录', 'error');
      return;
    }

    fetch(`${API_BASE}/download-all`, { headers: authHeaders() })
      .then(res => {
        if (!res.ok) throw new Error('下载失败');
        return res.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `all-icu-records-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('下载完成');
      })
      .catch(err => showToast('下载失败: ' + err.message, 'error'));
  };

  // ========== 查看详情 ==========
  window.viewDetail = async function(id) {
    detailModal.classList.remove('hidden');

    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'detail-loading';
    loadingDiv.textContent = '加载中...';
    detailBody.innerHTML = '';
    detailBody.appendChild(loadingDiv);

    try {
      const res = await fetch(`${API_BASE}/records/${id}`, { headers: authHeaders() });

      if (res.status === 401) {
        showToast('认证失败', 'error');
        closeDetailModal();
        return;
      }

      const data = await res.json();

      if (!data.success || !data.record) {
        const noRecord = document.createElement('div');
        noRecord.className = 'detail-loading';
        noRecord.textContent = '记录不存在';
        detailBody.innerHTML = '';
        detailBody.appendChild(noRecord);
        return;
      }

      const r = data.record;

      // 使用 DOM API 安全构建（避免 XSS）
      detailBody.innerHTML = '';

      function addField(label, content) {
        const field = document.createElement('div');
        field.className = 'detail-field';

        const labelEl = document.createElement('div');
        labelEl.className = 'detail-field-label';
        labelEl.textContent = label;

        field.appendChild(labelEl);

        if (typeof content === 'string') {
          const val = document.createElement('div');
          val.className = 'detail-field-value';
          val.textContent = content;
          field.appendChild(val);
        } else {
          field.appendChild(content);
        }

        detailBody.appendChild(field);
      }

      // 记录编号
      addField('记录编号', r.id);

      // 提交时间
      addField('提交时间', formatDate(r.createTime));

      // 家属关系
      addField('家属关系', r.familyMemberName || '未知');

      // 患者签字 — 图片用 img src
      const patientPreview = document.createElement('div');
      patientPreview.className = 'detail-signature-preview';
      if (r.patientSignBase64) {
        const img = document.createElement('img');
        img.src = `data:image/png;base64,${r.patientSignBase64}`;
        img.alt = '患者签字';
        patientPreview.appendChild(img);
      } else {
        const span = document.createElement('span');
        span.style.cssText = 'color:#94a3b8;font-size:0.82rem';
        span.textContent = '签字图片已删除';
        patientPreview.appendChild(span);
      }
      addField('患者签字', patientPreview);

      // 家属签字
      const familyPreview = document.createElement('div');
      familyPreview.className = 'detail-signature-preview';
      if (r.familySignBase64) {
        const img = document.createElement('img');
        img.src = `data:image/png;base64,${r.familySignBase64}`;
        img.alt = '家属签字';
        familyPreview.appendChild(img);
      } else {
        const span = document.createElement('span');
        span.style.cssText = 'color:#94a3b8;font-size:0.82rem';
        span.textContent = '签字图片已删除';
        familyPreview.appendChild(span);
      }
      addField('家属签字', familyPreview);

    } catch (err) {
      detailBody.innerHTML = '';
      const errDiv = document.createElement('div');
      errDiv.className = 'detail-loading';
      errDiv.textContent = '加载失败: ' + err.message;
      detailBody.appendChild(errDiv);
    }
  };

  window.closeDetailModal = function() {
    detailModal.classList.add('hidden');
  };

  // 点击蒙层关闭详情
  detailModal.addEventListener('click', (e) => {
    if (e.target === detailModal) closeDetailModal();
  });

  // ========== 删除确认弹窗 ==========
  window.showDeleteModal = function(id) {
    deleteTargetId = id;
    deleteRecordInfo.textContent = id;
    deleteConfirmInput.value = '';
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.classList.add('disabled');
    deleteModal.classList.remove('hidden');
    deleteConfirmInput.focus();
  };

  window.closeDeleteModal = function() {
    deleteModal.classList.add('hidden');
    deleteTargetId = null;
    deleteConfirmInput.value = '';
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.classList.add('disabled');
  };

  // 实时检查确认输入
  deleteConfirmInput.addEventListener('input', function() {
    const isMatch = this.value.trim().toUpperCase() === 'DELETE';
    confirmDeleteBtn.disabled = !isMatch;
    confirmDeleteBtn.classList.toggle('disabled', !isMatch);
  });

  // 回车确认删除
  deleteConfirmInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !confirmDeleteBtn.disabled) {
      confirmDeleteBtn.click();
    }
  });

  // 确认永久删除
  confirmDeleteBtn.addEventListener('click', async function() {
    if (!deleteTargetId) return;

    const btn = this;
    btn.textContent = '删除中...';
    btn.disabled = true;
    btn.classList.add('disabled');

    try {
      const res = await fetch(`${API_BASE}/records/${deleteTargetId}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json();

      if (data.success) {
        showToast(`记录 ${deleteTargetId} 已永久删除`, 'success');
        closeDeleteModal();
        loadRecords();
      } else {
        showToast('删除失败: ' + data.message, 'error');
      }
    } catch (err) {
      showToast('网络错误，删除失败', 'error');
    } finally {
      btn.textContent = '确认永久删除';
    }
  });

  // 点击蒙层关闭删除弹窗
  deleteModal.addEventListener('click', (e) => {
    if (e.target === deleteModal) closeDeleteModal();
  });

  // ========== 刷新 ==========
  window.refreshRecords = function() {
    loadRecords();
    showToast('已刷新');
  };

  // ========== 键盘快捷键 ==========
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDeleteModal();
      closeDetailModal();
    }
  });

  // ========== 启动 ==========
  document.addEventListener('DOMContentLoaded', loadRecords);

})();
