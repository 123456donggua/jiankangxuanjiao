/**
 * main.js - ICU 宣教页面主逻辑
 */
(function() {
  'use strict';

  // ========== 宣教内容（后续可直接在此编辑） ==========
  const EDUCATION_CONTENT = [
    {
      title: '探视制度',
      text: 'ICU 实行限制探视制度，每天固定时间探视，每次限1-2人，探视时间不超过15分钟。探视期间请保持安静，关闭手机或将手机调至静音状态。'
    },
    {
      title: '患者沟通',
      text: '因患者使用呼吸机或气管插管，暂时无法说话。医护人员会通过手势、写字板、图片等方式与患者沟通。家属可多与患者进行眼神交流和肢体接触（如握手），给予情感支持。'
    },
    {
      title: '个人物品',
      text: '患者个人物品请交由护士站统一保管。贵重物品请勿带入 ICU。请勿自行给患者喂食或喂水，以免造成误吸。'
    },
    {
      title: '感染控制',
      text: '入室前请穿好隔离衣、戴好口罩和帽子。有呼吸道感染症状者请暂缓探视。探视期间请勿触摸患者的伤口、管道和仪器设备。'
    },
    {
      title: '患者翻身与体位',
      text: '医护人员会定时为患者翻身，预防压力性损伤（褥疮）。家属请勿自行调整患者床位高度或改变患者体位，以免造成管道脱落或患者不适。'
    },
    {
      title: '费用说明',
      text: 'ICU 费用按日结算，每日费用清单可通过医院 APP 或微信公众号查询。如有疑问可联系护士长或科室财务人员。'
    }
  ];

  // ========== DOM 引用 ==========
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const loadingOverlay = $('#loading-overlay');
  const educationContent = $('#education-content');
  const patientCanvas = $('#patient-canvas');
  const familyCanvas = $('#family-canvas');
  const familyRelation = $('#family-relation');
  const submitBtn = $('#submit-btn');
  const successModal = $('#success-modal');
  const recordIdDisplay = $('#record-id-display');
  const patientPlaceholder = $('#patient-placeholder');
  const familyPlaceholder = $('#family-placeholder');
  const patientWrapper = $('#patient-wrapper');
  const familyWrapper = $('#family-wrapper');

  let patientPad = null;
  let familyPad = null;

  // ========== 初始化宣教内容 ==========
  function renderEducationContent() {
    educationContent.innerHTML = '';

    if (!EDUCATION_CONTENT || EDUCATION_CONTENT.length === 0) {
      educationContent.innerHTML = `
        <div class="edu-empty">
          <svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-12a4 4 0 00-4-4H12a4 4 0 00-4 4m32 0h-4"/>
          </svg>
          <p>宣教内容待补充</p>
        </div>
      `;
      return;
    }

    EDUCATION_CONTENT.forEach((item, index) => {
      const div = document.createElement('div');
      div.className = 'edu-item';
      div.style.animationDelay = `${index * 0.08}s`;
      div.innerHTML = `
        <div class="edu-item-title">${item.title}</div>
        <div class="edu-item-text">${item.text}</div>
      `;
      educationContent.appendChild(div);
    });
  }

  // ========== 初始化签字板 ==========
  function initSignaturePads() {
    patientPad = new SignaturePad(patientCanvas, {
      penColor: '#0f172a',
      penWidth: 2.5,
      minStrokeWidth: 1,
      maxStrokeWidth: 4,
      onBegin: () => {
        patientWrapper.classList.add('active');
        patientPlaceholder.classList.add('hidden');
      },
      onEnd: () => {
        if (!patientPad.isEmpty()) {
          patientWrapper.classList.add('signed');
        }
      },
      onChange: (hasContent) => {
        if (hasContent) {
          patientWrapper.classList.add('signed');
          patientPlaceholder.classList.add('hidden');
        } else {
          patientWrapper.classList.remove('signed');
          patientPlaceholder.classList.remove('hidden');
        }
        patientWrapper.classList.remove('error');
      }
    });

    familyPad = new SignaturePad(familyCanvas, {
      penColor: '#0f172a',
      penWidth: 2.5,
      minStrokeWidth: 1,
      maxStrokeWidth: 4,
      onBegin: () => {
        familyWrapper.classList.add('active');
        familyPlaceholder.classList.add('hidden');
      },
      onEnd: () => {
        if (!familyPad.isEmpty()) {
          familyWrapper.classList.add('signed');
        }
      },
      onChange: (hasContent) => {
        if (hasContent) {
          familyWrapper.classList.add('signed');
          familyPlaceholder.classList.add('hidden');
        } else {
          familyWrapper.classList.remove('signed');
          familyPlaceholder.classList.remove('hidden');
        }
        familyWrapper.classList.remove('error');
      }
    });
  }

  // ========== 清除签字 ==========
  window.clearSignature = function(type) {
    if (type === 'patient' && patientPad) {
      patientPad.clear();
      patientWrapper.classList.remove('active', 'signed', 'error');
      patientPlaceholder.classList.remove('hidden');
    } else if (type === 'family' && familyPad) {
      familyPad.clear();
      familyWrapper.classList.remove('active', 'signed', 'error');
      familyPlaceholder.classList.remove('hidden');
    }
  };

  // ========== 验证 ==========
  function validate() {
    let valid = true;

    // 验证患者签字
    if (!patientPad || patientPad.isEmpty()) {
      patientWrapper.classList.add('error');
      patientWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
      valid = false;
    }

    // 验证家属签字 + 关系
    if (!familyPad || familyPad.isEmpty()) {
      familyWrapper.classList.add('error');
      familyWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
      valid = false;
    }

    const relation = familyRelation.value.trim();
    if (!relation) {
      familyRelation.style.borderColor = '#ef4444';
      familyRelation.style.boxShadow = '0 0 0 3px rgba(239,68,68,0.15)';
      familyRelation.focus();
      valid = false;
    }

    return valid;
  }

  // ========== 提交 ==========
  window.handleSubmit = async function() {
    // 清除之前的错误状态
    patientWrapper.classList.remove('error');
    familyWrapper.classList.remove('error');
    familyRelation.style.borderColor = '';
    familyRelation.style.boxShadow = '';

    if (!validate()) return;

    // 禁用按钮防止重复提交
    submitBtn.classList.add('disabled');
    submitBtn.querySelector('.btn-text').textContent = '提交中...';

    try {
      const patientData = patientPad.toTrimmedDataURL();
      const familyData = familyPad.toTrimmedDataURL();
      const relation = familyRelation.value.trim();

      const payload = {
        patientSignData: patientData,
        familyMemberName: relation,
        familySignData: familyData,
        content: EDUCATION_CONTENT
      };

      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await res.json();

      if (result.success) {
        // 显示成功
        recordIdDisplay.textContent = result.id;
        successModal.classList.remove('hidden');
        // 重置表单
        patientPad.clear();
        familyPad.clear();
        familyRelation.value = '';
        patientPlaceholder.classList.remove('hidden');
        familyPlaceholder.classList.remove('hidden');
        patientWrapper.classList.remove('signed');
        familyWrapper.classList.remove('signed');
      } else {
        alert('提交失败: ' + result.message);
      }
    } catch (err) {
      alert('网络错误，请检查网络后重试');
      console.error('[提交错误]', err);
    } finally {
      submitBtn.classList.remove('disabled');
      submitBtn.querySelector('.btn-text').textContent = '确认提交';
    }
  };

  // ========== 自检后端连接 ==========
  function checkBackendConnection() {
    fetch('/api/records', { method: 'HEAD' })
      .then(() => console.log('[连接] 后端连接正常'))
      .catch(() => {
        console.error('[连接] 后端连接失败 — 请确认通过服务器网址访问页面');
        // 3秒后如果还连不上，显示提示
        setTimeout(() => {
          const msg = document.createElement('div');
          msg.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#ef4444;color:white;padding:12px 20px;text-align:center;font-size:14px;z-index:9999;font-family:sans-serif';
          msg.textContent = '⚠ 无法连接后端服务，请确认网络正常或联系管理员';
          document.body.prepend(msg);
        }, 3000);
      });
  }

  // ========== 启动 ==========
  document.addEventListener('DOMContentLoaded', function() {
    checkBackendConnection();
    renderEducationContent();
    initSignaturePads();

    // 隐藏加载遮罩
    setTimeout(() => {
      loadingOverlay.classList.add('hidden');
    }, 600);
  });

})();
