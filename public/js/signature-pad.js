/**
 * SignaturePad - 手写签字板
 * 基于 Canvas 的跨设备手写签字组件
 */
class SignaturePad {
  /**
   * @param {string|HTMLCanvasElement} canvasEl - Canvas 元素或选择器
   * @param {Object} options - 配置项
   */
  constructor(canvasEl, options = {}) {
    const el = typeof canvasEl === 'string'
      ? document.querySelector(canvasEl)
      : canvasEl;

    if (!el || el.tagName !== 'CANVAS') {
      throw new Error('SignaturePad: 需要提供一个有效的 Canvas 元素');
    }

    this.canvas = el;
    this.ctx = el.getContext('2d');

    // 配置
    this.options = Object.assign({
      penColor: '#0f172a',
      penWidth: 2.5,
      bgColor: '#ffffff',
      lineCap: 'round',
      lineJoin: 'round',
      minStrokeWidth: 1,
      maxStrokeWidth: 4,
      velocityWeight: 0.7,
    }, options);

    // 状态
    this._isDrawing = false;
    this._isEmpty = true;
    this._points = [];
    this._lastVelocity = 0;
    this._lastWidth = this.options.penWidth;

    this._setupCanvas();
    this._bindEvents();

    // 回调
    this.onBegin = options.onBegin || null;
    this.onEnd = options.onEnd || null;
    this.onChange = options.onChange || null;
  }

  /** 初始化 Canvas 高清显示 */
  _setupCanvas() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    // 只有未显式设置尺寸时才根据 DPR 调整
    if (!this.canvas.dataset.manualSize) {
      this.canvas.width = rect.width * dpr;
      this.canvas.height = rect.height * dpr;
      this.canvas.style.width = rect.width + 'px';
      this.canvas.style.height = rect.height + 'px';
      this.ctx.scale(dpr, dpr);
    }

    this.ctx.lineCap = this.options.lineCap;
    this.ctx.lineJoin = this.options.lineJoin;
    this._clearCanvas();
  }

  /** 背景清空 */
  _clearCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    this.ctx.fillStyle = this.options.bgColor;
    this.ctx.fillRect(0, 0, w, h);
  }

  /** 清空签字 */
  clear() {
    this._isDrawing = false;
    this._isEmpty = true;
    this._points = [];
    this._clearCanvas();
    if (this.onChange) this.onChange(false);
  }

  /** 是否为空 */
  isEmpty() {
    return this._isEmpty;
  }

  /** 获取签字数据 URL */
  toDataURL(type = 'image/png', quality = 1) {
    return this.canvas.toDataURL(type, quality);
  }

  /** 获取签字数据（仅包含笔迹的最小矩形区域，剔除白边） */
  toTrimmedDataURL(type = 'image/png', quality = 1) {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    const ctx = this.ctx;

    // 获取像素数据
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    let top = h, bottom = 0, left = w, right = 0;

    // 扫描非白色像素边界
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        // 非纯白像素（取阈值）
        if (data[i] < 250 || data[i+1] < 250 || data[i+2] < 250) {
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
    }

    // 如果没有任何笔迹
    if (left > right || top > bottom) {
      return this.toDataURL(type, quality);
    }

    // 增加 10px 边距
    const pad = 10;
    left = Math.max(0, left - pad);
    top = Math.max(0, top - pad);
    right = Math.min(w - 1, right + pad);
    bottom = Math.min(h - 1, bottom + pad);

    const cropW = right - left + 1;
    const cropH = bottom - top + 1;

    // 创建离屏 Canvas 裁剪
    const offscreen = document.createElement('canvas');
    offscreen.width = cropW;
    offscreen.height = cropH;
    const offCtx = offscreen.getContext('2d');

    offCtx.drawImage(
      this.canvas,
      left, top, cropW, cropH,
      0, 0, cropW, cropH
    );

    return offscreen.toDataURL(type, quality);
  }

  /** 从数据 URL 加载 */
  fromDataURL(dataUrl, callback) {
    const img = new Image();
    img.onload = () => {
      this._clearCanvas();
      this.ctx.drawImage(img, 0, 0);
      this._isEmpty = false;
      if (callback) callback();
      if (this.onChange) this.onChange(true);
    };
    img.src = dataUrl;
  }

  // ========== 事件绑定 ==========
  _bindEvents() {
    // 鼠标事件
    this.canvas.addEventListener('mousedown', (e) => this._startStroke(e));
    this.canvas.addEventListener('mousemove', (e) => this._drawStroke(e));
    this.canvas.addEventListener('mouseup', (e) => this._endStroke(e));
    this.canvas.addEventListener('mouseleave', (e) => this._endStroke(e));

    // 触摸事件
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      this._startStroke(touch);
    }, { passive: false });

    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      this._drawStroke(touch);
    }, { passive: false });

    this.canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      this._endStroke(e);
    }, { passive: false });

    // 触摸中断（来电话、系统弹窗等）— 重置绘图状态
    this.canvas.addEventListener('touchcancel', (e) => {
      e.preventDefault();
      this._endStroke(e);
    }, { passive: false });

    // 窗口变化重新适配
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const dataUrl = this.isEmpty() ? null : this.toDataURL();
        this._setupCanvas();
        if (dataUrl) this.fromDataURL(dataUrl);
      }, 300);
    });
  }

  // ========== 坐标获取 ==========
  _getPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX || e.pageX) - rect.left,
      y: (e.clientY || e.pageY) - rect.top
    };
  }

  // ========== 绘画逻辑 ==========
  _startStroke(e) {
    e.preventDefault();
    this._isDrawing = true;
    this._points = [];
    const pos = this._getPos(e);
    this._points.push({ x: pos.x, y: pos.y, time: Date.now() });

    this.ctx.beginPath();
    this.ctx.moveTo(pos.x, pos.y);

    if (this.onBegin) this.onBegin();
  }

  _drawStroke(e) {
    if (!this._isDrawing) return;
    e.preventDefault();

    const pos = this._getPos(e);
    const prev = this._points[this._points.length - 1];

    if (!prev) return;

    // 计算速度以调整压感
    const time = Date.now();
    const dt = time - (prev.time || time);
    const dist = Math.sqrt(
      Math.pow(pos.x - prev.x, 2) + Math.pow(pos.y - prev.y, 2)
    );
    const velocity = dt > 0 ? dist / dt : 0;
    const velocityNormalized = Math.min(1, velocity / 0.5);

    // 压力模拟：越慢越粗
    const strokeWidth = this.options.maxStrokeWidth -
      (velocityNormalized * (this.options.maxStrokeWidth - this.options.minStrokeWidth));

    // 平滑过渡
    const width = this._lastWidth * (1 - this.options.velocityWeight) +
      strokeWidth * this.options.velocityWeight;
    this._lastWidth = width;

    this.ctx.lineWidth = width;
    this.ctx.strokeStyle = this.options.penColor;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    // 二次贝塞尔插值实现平滑
    if (this._points.length >= 2) {
      const mid = {
        x: (prev.x + pos.x) / 2,
        y: (prev.y + pos.y) / 2
      };
      this.ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y);
    } else {
      this.ctx.lineTo(pos.x, pos.y);
    }

    this.ctx.stroke();

    this._points.push({ x: pos.x, y: pos.y, time });
  }

  _endStroke(e) {
    if (!this._isDrawing) return;
    this._isDrawing = false;

    // 至少画了一点
    if (this._points.length > 1) {
      this._isEmpty = false;
      if (this.onChange) this.onChange(true);
    } else {
      // 单点（点击未拖动）画一个点
      this._isEmpty = false;
      this.ctx.beginPath();
      this.ctx.arc(this._points[0].x, this._points[0].y, this.options.penWidth, 0, Math.PI * 2);
      this.ctx.fillStyle = this.options.penColor;
      this.ctx.fill();
      if (this.onChange) this.onChange(true);
    }

    if (this.onEnd) this.onEnd();
  }
}
