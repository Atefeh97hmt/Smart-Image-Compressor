// Utilities
const fmtSize = bytes => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(bytes)/Math.log(k));
  return parseFloat((bytes / Math.pow(k,i)).toFixed(2)) + ' ' + sizes[i];
}

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const previewList = document.getElementById('previewList');
const formatEl = document.getElementById('format');
const qualityEl = document.getElementById('quality');
const qualityVal = document.getElementById('qualityVal');
const maxDim = document.getElementById('maxDim');
const maxDimVal = document.getElementById('maxDimVal');
const compressAllBtn = document.getElementById('compressAll');
const clearAllBtn = document.getElementById('clearAll');
const progressBar = document.getElementById('progressBar');

let files = [];

qualityEl.addEventListener('input', ()=> qualityVal.textContent = qualityEl.value);
maxDim.addEventListener('input', ()=> maxDimVal.textContent = maxDim.value);

// handle drag-n-drop
['dragenter','dragover'].forEach(ev=>{
  dropZone.addEventListener(ev, e=>{ e.preventDefault(); e.stopPropagation(); dropZone.classList.add('dragover'); });
});
['dragleave','drop'].forEach(ev=>{
  dropZone.addEventListener(ev, e=>{ e.preventDefault(); e.stopPropagation(); dropZone.classList.remove('dragover'); });
});

dropZone.addEventListener('drop', e=>{
  const dt = e.dataTransfer;
  handleFiles(dt.files);
});

fileInput.addEventListener('change', e=> handleFiles(e.target.files));

// accept paste as well
dropZone.addEventListener('paste', e=>{
  const clipboard = e.clipboardData || window.clipboardData;
  handleFiles(clipboard.files);
});

function handleFiles(list){
  const arr = Array.from(list).filter(f => f.type && f.type.startsWith('image'));
  if (!arr.length) return;
  arr.forEach(f=>{
    const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2,9);
    files.push({file:f,id,compressed:null,progress:0});
  });
  renderPreviews();
}

function renderPreviews(){
  previewList.innerHTML = '';
  files.forEach((item, idx)=>{
    const div = document.createElement('div');
    div.className = 'previewItem card small';
    div.style.padding = '8px';

    const img = document.createElement('img');
    img.className = 'thumb';
    img.alt = item.file.name;
    img.src = URL.createObjectURL(item.file);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = `<b>${escapeHtml(item.file.name)}</b>
      <div class="muted">${fmtSize(item.file.size)}</div>
      <div style="margin-top:6px" id="meta-${item.id}"></div>
    `;

    const controls = document.createElement('div');
    controls.className = 'controls';

    const compBtn = document.createElement('button');
    compBtn.className = 'btn';
    compBtn.innerText = 'Compress';
    compBtn.addEventListener('click', ()=> compressSingle(idx));

    const dlBtn = document.createElement('button');
    dlBtn.className = 'downloadBtn';
    dlBtn.innerText = 'Download';
    dlBtn.disabled = true;
    dlBtn.addEventListener('click', ()=>{
      if (!item.compressed) return;
      const url = URL.createObjectURL(item.compressed.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = compressedFilename(item.file.name, item.compressed.type);
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    const removeBtn = document.createElement('button');
    removeBtn.className = 'downloadBtn';
    removeBtn.innerText = 'Remove';
    removeBtn.addEventListener('click', ()=>{
      files = files.filter((_,i)=> i!==idx);
      renderPreviews();
    });

    controls.appendChild(compBtn);
    controls.appendChild(dlBtn);
    controls.appendChild(removeBtn);

    div.appendChild(img);
    div.appendChild(meta);
    div.appendChild(controls);

    previewList.appendChild(div);

    // store references for later
    item.dom = {metaEl: document.getElementById(`meta-${item.id}`), dlBtn, compBtn };
    updateItemMeta(item);
  });
}

function updateItemMeta(item){
  if (!item) return;
  const el = item.dom?.metaEl;
  if (!el) return;
  if (!item.compressed) {
    el.innerHTML = `<span class="muted">Not compressed</span>`;
  } else {
    el.innerHTML = `
<div class="muted">Output: ${fmtSize(item.compressed.blob.size)} — ${Math.round(100 - (item.compressed.blob.size / item.file.size) * 100)}% reduction</div>    `;
  }
  if (item.dom?.dlBtn) item.dom.dlBtn.disabled = !item.compressed;
}

function compressedFilename(orig, mime){
  const ext = mimeToExt(mime);
  const base = orig.replace(/\.[^.]+$/, '');
  return `${base}-compressed.${ext}`;
}
function mimeToExt(mime){
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'img';
}

async function compressSingle(index){
  const item = files[index];
  if (!item) return;
  item.dom.compBtn.disabled = true;
  const opts = {
    type: formatEl.value,
    quality: parseFloat(qualityEl.value),
    maxDim: parseInt(maxDim.value,10)
  };
  try{
    const blob = await compressImageFile(item.file, opts, p=>{
      item.progress = p; updateProgress();
    });
    item.compressed = {blob, type: blob.type};
    updateItemMeta(item);
  }catch(err){
    console.error(err);
    alert('Compression error: ' + err.message);
    } finally{
    item.dom.compBtn.disabled = false;
    updateProgress();
  }
}

compressAllBtn.addEventListener('click', async () => {
  if (!files.length) return alert('Please add images first');
  for (let i = 0; i < files.length; i++) {
    await compressSingle(i);
  }
  alert('All images have been compressed');
});

clearAllBtn.addEventListener('click', () => {
  if (!confirm('Clear all files?')) return;
  files = [];
  renderPreviews();
  updateProgress();
});

function updateProgress(){
  const total = files.length;
  if (!total){ progressBar.style.width = '0%'; return }
  const sum = files.reduce((s,i)=> s + (i.progress || 0), 0);
  const pct = Math.round((sum / (total*100)) * 100);
  progressBar.style.width = pct + '%';
}

// Core compression function
function compressImageFile(file, opts = {}, onProgress = ()=>{}){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onerror = e => reject(new Error('Failed to read file'));
    reader.onload = () =>{
      const img = new Image();
      img.onload = async ()=>{
        try{
          const canvas = document.createElement('canvas');
          let {width, height} = img;
          const maxDim = opts.maxDim || 2048;
          if (width > maxDim || height > maxDim){
            const ratio = Math.min(maxDim/width, maxDim/height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0,0,width,height);
          // draw with smoothing
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img,0,0,width,height);

          // browsers don't provide progress for canvas.toBlob, so simulate progress
          simulateProgress(onProgress).then(()=>{
            canvas.toBlob(blob=>{
              if (!blob) return reject(new Error('Failed to convert canvas to blob'));
              // if PNG selected but type is image/png, quality is ignored
              // ensure resulting blob has requested type (some browsers may not honor png for toBlob if canvas has transparency)
              resolve(blob);
            }, opts.type || 'image/jpeg', opts.quality || 0.8);
          });

        }catch(err){ reject(err) }
      };
      img.onerror = ()=> reject(new Error('Failed to load image (possibly corrupted)'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// simulate progress to give UX feedback
function simulateProgress(cb){
  return new Promise(res=>{
    let p = 0;
    const id = setInterval(()=>{
      p += Math.random()*18 + 6;
      if (p >= 98){ p = 98 }
      cb(Math.round(p));
    }, 90);
    setTimeout(()=>{
      clearInterval(id);
      cb(100);
      setTimeout(res,150);
    }, 700 + Math.random()*600);
  });
}

// helper: escape html
function escapeHtml(s){ return s.replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) }

// quick keyboard accessibility
dropZone.addEventListener('keydown', e=>{
  if (e.key === 'Enter' || e.key === ' ') fileInput.click();
});

// paste on document
document.addEventListener('paste', e=>{
  const items = (e.clipboardData || window.clipboardData).files;
  if (items && items.length) handleFiles(items);
});

// support compressing on drop automatically (optional)
// you can enable automatic compression on add by uncommenting next lines
// const autoCompress = false;
// if (autoCompress) fileInput.addEventListener('change', ()=> compressAllBtn.click());

// end
