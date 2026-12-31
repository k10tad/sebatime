(function () {
    "use strict";

    const DB_NAME = "haven-huella-db";
    const STORE_NAME = "memories";
    const ALBUM_PAGE_SIZE = 25;
    const $ = id => document.getElementById(id);
    const e = {
        open:$("openHuella"), close:$("closeHuella"), overlay:$("huellaOverlay"),
        albumTab:$("huellaAlbumTab"), calendarTab:$("huellaCalendarTab"), album:$("huellaAlbumPanel"), calendar:$("huellaCalendarPanel"),
        input:$("huellaFileInput"), add:$("huellaAddButton"), grid:$("huellaGrid"), empty:$("huellaEmpty"), count:$("huellaCount"),
        pager:$("huellaPager"), pageStatus:$("huellaPageStatus"), prevPage:$("huellaPrevPage"), nextPage:$("huellaNextPage"),
        register:$("huellaPhotoRegister"), registerForm:$("huellaPhotoRegisterForm"), registerPreview:$("huellaPhotoRegisterPreview"),
        registerCount:$("huellaPhotoRegisterCount"), registerDate:$("huellaPhotoRegisterDate"), registerNote:$("huellaPhotoRegisterNote"),
        viewer:$("huellaViewer"), image:$("huellaViewerImage"), note:$("huellaViewerNote"), photoDate:$("huellaViewerDate"), comment:$("huellaSebasComment"),
        prev:$("huellaPrevMonth"), next:$("huellaNextMonth"), monthTitle:$("huellaCalendarTitle"), calendarGrid:$("huellaCalendarGrid"),
        selectedTitle:$("huellaSelectedDateTitle"), dayEntries:$("huellaDayEntries"), dayEmpty:$("huellaDayEmpty"),
        editor:$("huellaEntryEditor"), form:$("huellaEntryForm"), entryId:$("huellaEntryId"), entryType:$("huellaEntryType"),
        entryDate:$("huellaEntryDate"), entryTitle:$("huellaEntryTitle"), entryTime:$("huellaEntryTime"), timeField:$("huellaEntryTimeField"),
        entryBody:$("huellaEntryBody"), bodyLabel:$("huellaEntryBodyLabel"), entryDelete:$("huellaEntryDelete"), editorTitle:$("huellaEntryEditorTitle"), editorKicker:$("huellaEntryKicker")
    };
    [e.overlay,e.register,e.viewer,e.editor].forEach(layer => { if (layer && layer.parentElement !== document.body) document.body.appendChild(layer); });

    let dbPromise;
    let currentPhoto;
    let viewerUrl="";
    let registerBusy=false, viewerBusy=false;
    let pendingPhotos=[];
    let pendingPreviewUrl="";
    let albumPage=0;
    let albumRenderId=0;
    let selected = new Date();
    let month = new Date(selected.getFullYear(), selected.getMonth(), 1);
    const urls = new Set();
    const comments = [
        "……悪くない。残しておけ。",
        "お前が見ていたものを、俺も覚えておこう。",
        "この一枚には、随分と気を許しているらしい。",
        "消すな。俺が見返す。",
        "写真は記憶より正直だ。だから価値がある。",
        "また一つ増えたな。……歓迎する。"
    ];

    function openDb() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve,reject) => {
            const request = indexedDB.open(DB_NAME, 1);
            request.onupgradeneeded = () => {
                const store = request.result.createObjectStore(STORE_NAME, { keyPath:"id" });
                store.createIndex("dateKey","dateKey");
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        return dbPromise;
    }
    async function storeAction(mode, action) {
        const db = await openDb();
        if(mode==="readwrite"&&window.HavenRestoringBackup)throw new Error("復元処理中です。");
        return new Promise((resolve,reject) => {
            const tx = db.transaction(STORE_NAME,mode);
            const result = action(tx.objectStore(STORE_NAME));
            tx.oncomplete = () => resolve(result);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error||new Error("保存が中断された。"));
        });
    }
    async function getAllEntries() {
        const db = await openDb();
        return new Promise((resolve,reject) => {
            const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    }
    const put = value => storeAction("readwrite", store => store.put(value));
    const remove = id => storeAction("readwrite", store => store.delete(id));
    const clearEntries = () => storeAction("readwrite", store => store.clear());
    const id = () => crypto.randomUUID?.() || `haven-${Date.now()}-${Math.random()}`;
    const key = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
    function validDateKey(value) {
        if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return false;
        const d=new Date(value+"T00:00:00Z");
        return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
    }
    const fromKey = value => { const [y,m,d] = value.split("-").map(Number); return new Date(y,m-1,d,12); };
    const format = date => date.toLocaleDateString("ja-JP",{year:"numeric",month:"long",day:"numeric",weekday:"short"});
    const objectUrl = blob => { const url=URL.createObjectURL(blob); urls.add(url); return url; };
    const revoke = () => { urls.forEach(URL.revokeObjectURL); urls.clear(); };
    async function thumbnail(blob) {
        // Keep full-size originals unchanged; only the visible page receives thumbnails.
        const url=URL.createObjectURL(blob);
        try {
            const img=new Image();
            await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
            const width=img.naturalWidth,height=img.naturalHeight;
            if(!width||!height)throw new Error("画像を表示できません。");
            const ratio=Math.min(1,240/Math.max(width,height));
            const canvas=document.createElement("canvas");
            canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
            const ctx=canvas.getContext("2d"); if(!ctx)throw new Error("canvas");
            ctx.drawImage(img,0,0,canvas.width,canvas.height);
            const thumb=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.85));
            canvas.width=canvas.height=1;
            return thumb||blob;
        } catch (_) { return blob; } finally { URL.revokeObjectURL(url); }
    }
    function clearAlbumUrls(){albumRenderId++;revoke();}
    function setPhotoStatus(id,text){const status=$(id);if(status)status.textContent=text;}
    function setRegisterBusy(value){registerBusy=value;e.registerForm?.querySelectorAll("button,input,textarea").forEach(el=>el.disabled=value);}
    function setViewerBusy(value){viewerBusy=value;e.viewer?.querySelectorAll("button,input,textarea").forEach(el=>el.disabled=value);}

    async function renderAlbum() {
        const renderId=++albumRenderId;
        const entries=await getAllEntries();
        if(renderId!==albumRenderId)return;
        revoke();
        const photos=entries.filter(x=>x.entryType==="memory" && x.imageBlob instanceof Blob).sort((a,b)=>{
            const aDate=/^\d{4}-\d{2}-\d{2}$/.test(a.dateKey||"")?a.dateKey:"";
            const bDate=/^\d{4}-\d{2}-\d{2}$/.test(b.dateKey||"")?b.dateKey:"";
            if(aDate&&bDate&&aDate!==bDate)return bDate.localeCompare(aDate);
            if(aDate!==bDate)return aDate?-1:1;
            return (b.createdAt||0)-(a.createdAt||0);
        });
        const totalPages=Math.max(1,Math.ceil(photos.length/ALBUM_PAGE_SIZE));
        albumPage=Math.min(Math.max(0,albumPage),totalPages-1);
        const pagePhotos=photos.slice(albumPage*ALBUM_PAGE_SIZE,(albumPage+1)*ALBUM_PAGE_SIZE);
        e.grid.replaceChildren(); e.count.textContent=`${photos.length}枚`; e.empty.hidden=photos.length>0;
        e.pager.hidden=photos.length<=ALBUM_PAGE_SIZE;
        e.pageStatus.textContent=`${albumPage+1} / ${totalPages}`;
        e.prevPage.disabled=albumPage===0;
        e.nextPage.disabled=albumPage>=totalPages-1;
        const pending=[];
        pagePhotos.forEach(photo => {
            const button=document.createElement("button"); button.type="button"; button.className="huella-photo";
            const image=document.createElement("img"); image.alt=photo.note || "Vestigioの写真";image.loading="lazy";image.decoding="async";pending.push({image,photo});
            const label=document.createElement("span"); label.textContent=photo.dateKey?fromKey(photo.dateKey).toLocaleDateString("ja-JP",{month:"numeric",day:"numeric"}):"日付なし";
            button.append(image,label); button.addEventListener("click",()=>openPhoto(photo)); e.grid.append(button);
        });
        // Sequential decoding keeps multiple full-resolution images out of memory at once.
        for(const {image,photo} of pending){
            if(renderId!==albumRenderId)return;
            const thumb=await thumbnail(photo.imageBlob);
            if(renderId!==albumRenderId)return;
            image.src=objectUrl(thumb);
        }
    }
    async function renderCalendar() {
        const entries=await getAllEntries(), year=month.getFullYear(), mon=month.getMonth();
        e.monthTitle.textContent=`${year}年 ${mon+1}月`; e.calendarGrid.replaceChildren();
        for(let i=0;i<new Date(year,mon,1).getDay();i++) e.calendarGrid.append(document.createElement("span"));
        for(let day=1;day<=new Date(year,mon+1,0).getDate();day++) {
            const date=new Date(year,mon,day,12), dateKey=key(date), items=entries.filter(x=>x.dateKey===dateKey);
            const button=document.createElement("button"); button.type="button"; button.className="huella-calendar-day";
            button.innerHTML=`<span>${day}</span><small></small>`;
            if(dateKey===key(selected)) button.classList.add("selected");
            if(dateKey===key(new Date())) button.classList.add("today");
            if(items.length) button.classList.add("has-entry");
            button.addEventListener("click",()=>{selected=date;renderCalendar();}); e.calendarGrid.append(button);
        }
        renderDay(entries);
    }
    function visibleEntryBody(entry) {
        const body=entry?.body||"";
        // Only machine-generated weekly letters are normalized, not a personal
        // diary or photo caption. Older stored records remain unmodified.
        if(entry?.systemType!=="weekly-review" || typeof window.havenSebasVoiceText!=="function") return body;
        return body.split("\n").map(line=>line.startsWith("セバス：「") ? window.havenSebasVoiceText(line) : line).join("\n");
    }
    function renderDay(entries) {
        const items=entries.filter(x=>x.dateKey===key(selected)).sort((a,b)=>(a.time||"99").localeCompare(b.time||"99"));
        e.selectedTitle.textContent=format(selected); e.dayEntries.replaceChildren(); e.dayEmpty.hidden=items.length>0;
        items.forEach(entry => {
            const card=document.createElement("article"); card.className="huella-day-entry";
            const button=document.createElement("button"); button.type="button";
            const tag=document.createElement("span");tag.className="huella-entry-tag";tag.textContent=entry.entryType==="memory"?"写真":entry.entryType==="plan"?"予定":"日記";
            const heading=document.createElement("strong");heading.textContent=entry.title||entry.note||"記録";
            button.append(tag,heading,document.createTextNode(` ${entry.time||""}`));
            button.addEventListener("click",()=>entry.entryType==="memory"?openPhoto(entry):openEditor(entry.entryType,entry));
            card.append(button); if(entry.body){const p=document.createElement("p");p.textContent=visibleEntryBody(entry);card.append(p);} e.dayEntries.append(card);
        });
    }
    function switchMode(mode) {
        const album=mode==="album"; e.album.hidden=!album;e.calendar.hidden=album;e.albumTab.classList.toggle("active",album);e.calendarTab.classList.toggle("active",!album);
        if(album)renderAlbum();else{clearAlbumUrls();renderCalendar();}
    }
    function openOverlay(){albumPage=0;e.overlay.hidden=false;document.body.classList.add("huella-open");switchMode("album");}
    function closeOverlay(){if(registerBusy||viewerBusy)return;e.overlay.hidden=true;e.register.hidden=true;e.editor.hidden=true;closePhoto();closePhotoRegistration();clearAlbumUrls();document.body.classList.remove("huella-open");}
    function openPhoto(photo){if(viewerBusy)return;closePhoto();currentPhoto=photo;viewerUrl=URL.createObjectURL(photo.imageBlob);e.image.src=viewerUrl;e.note.value=photo.note||"";e.photoDate.value=photo.dateKey;e.comment.textContent=comments[Math.floor(Math.random()*comments.length)];setPhotoStatus("huellaViewerStatus","");e.viewer.hidden=false;}
    function closePhoto(){if(viewerBusy)return;e.viewer.hidden=true;e.image.removeAttribute("src");if(viewerUrl){URL.revokeObjectURL(viewerUrl);viewerUrl="";}currentPhoto=null;}
    function openPhotoRegistration(files) {
        if(registerBusy)return;
        setPhotoStatus("huellaRegisterStatus","");
        pendingPhotos=[...files].filter(file=>file.type.startsWith("image/"));
        if(!pendingPhotos.length){e.input.value="";return;}
        if(pendingPreviewUrl)URL.revokeObjectURL(pendingPreviewUrl);
        pendingPreviewUrl=URL.createObjectURL(pendingPhotos[0]);
        e.registerPreview.src=pendingPreviewUrl;
        e.registerCount.textContent=pendingPhotos.length>1?`${pendingPhotos.length}枚を選択中`:pendingPhotos[0].name;
        e.registerDate.value=key(new Date());
        e.registerNote.value="";
        e.register.hidden=false;
    }
    function closePhotoRegistration(){
        if(registerBusy)return;
        e.register.hidden=true;
        e.input.value="";
        pendingPhotos=[];
        if(pendingPreviewUrl){URL.revokeObjectURL(pendingPreviewUrl);pendingPreviewUrl="";}
        e.registerPreview?.removeAttribute("src");
    }
    async function savePhotoRegistration(event) {
        event.preventDefault();
        if(registerBusy||!pendingPhotos.length)return;
        const dateKey=e.registerDate.value;
        if(!validDateKey(dateKey)){setPhotoStatus("huellaRegisterStatus","正しい日付を入力してください。");return;}
        const note=e.registerNote.value.trim(), started=Date.now();
        const entries=pendingPhotos.map((file,index)=>({id:id(),entryType:"memory",imageBlob:file,fileName:file.name,mimeType:file.type,createdAt:started+index,dateKey,note,title:"",body:"",time:""}));
        setRegisterBusy(true);setPhotoStatus("huellaRegisterStatus",`${entries.length}枚をまとめて保存中…`);
        try {await importEntries(entries,{replace:false,render:false});}
        catch(error){console.error(error);setPhotoStatus("huellaRegisterStatus","保存できませんでした。写真は追加されていません。空き容量を確認して、もう一度試してください。");return;}
        finally {setRegisterBusy(false);}
        closePhotoRegistration();albumPage=0;
        if(!e.album.hidden)await renderAlbum();else await renderCalendar();
    }
    async function savePhoto(){
        if(!currentPhoto||viewerBusy)return;
        if(!validDateKey(e.photoDate.value)){setPhotoStatus("huellaViewerStatus","正しい日付を入力してください。");return;}
        setViewerBusy(true);setPhotoStatus("huellaViewerStatus","保存中…");
        try{await put({...currentPhoto,note:e.note.value.trim(),dateKey:e.photoDate.value,updatedAt:Date.now()});}
        catch(error){console.error(error);setPhotoStatus("huellaViewerStatus","保存できませんでした。もう一度試してください。");return;}
        finally{setViewerBusy(false);}
        closePhoto();if(!e.album.hidden)await renderAlbum();await renderCalendar();
    }
    async function deletePhoto(){
        if(!currentPhoto||viewerBusy||!confirm("この写真をVestigioから削除しますか？"))return;
        setViewerBusy(true);
        try{await remove(currentPhoto.id);}
        catch(error){console.error(error);setPhotoStatus("huellaViewerStatus","削除できませんでした。もう一度試してください。");return;}
        finally{setViewerBusy(false);}
        closePhoto();if(!e.album.hidden)await renderAlbum();await renderCalendar();
    }
    function openEditor(type,entry=null){e.entryId.value=entry?.id||"";e.entryType.value=type;e.entryDate.value=entry?.dateKey||key(selected);e.entryTitle.value=entry?.title||"";e.entryTime.value=entry?.time||"";e.entryBody.value=visibleEntryBody(entry);e.timeField.hidden=type!=="plan";e.editorKicker.textContent=type==="plan"?"PLAN":"DIARY";e.editorTitle.textContent=entry?"記録を編集":type==="plan"?"予定を追加":"日記を書く";e.entryDelete.hidden=!entry;e.editor.hidden=false;}
    function closeEditor(){e.editor.hidden=true;e.form.reset();}
    async function saveEntry(event){event.preventDefault();const old=(await getAllEntries()).find(x=>x.id===e.entryId.value);await put({...old,id:e.entryId.value||id(),entryType:e.entryType.value,dateKey:e.entryDate.value,title:e.entryTitle.value.trim(),time:e.entryType.value==="plan"?e.entryTime.value:"",body:e.entryBody.value.trim(),createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()});selected=fromKey(e.entryDate.value);month=new Date(selected.getFullYear(),selected.getMonth(),1);closeEditor();renderCalendar();}
    async function deleteText(){if(!e.entryId.value||!confirm("この記録をVestigioから削除しますか？"))return;await remove(e.entryId.value);closeEditor();renderCalendar();}
    async function importEntries(entries,{replace=true,beforeCommit=null,render=true}={}){
        if(!replace&&window.HavenRestoringBackup)throw new Error("復元処理中です。");
        const db=await openDb();
        await new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE_NAME,"readwrite"),store=tx.objectStore(STORE_NAME);
            let failed;
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(failed||tx.error||new Error("Vestigioの保存が中断されました。"));
            const abort=error=>{failed=error;try{tx.abort();}catch(_) {reject(error);}};
            try {
                if(replace)store.clear();
                for(const entry of entries||[])if(entry?.id)store.put(entry);
                if(beforeCommit){const pending=store.count();pending.onsuccess=()=>{try{beforeCommit();}catch(error){abort(error);}};}
            } catch(error){abort(error);}
        });
        if(render){await renderAlbum();if(!e.calendar.hidden)await renderCalendar();}
    }

    if(e.album) new MutationObserver(()=>{if(e.album.hidden)clearAlbumUrls();}).observe(e.album,{attributes:true,attributeFilter:["hidden"]});
    e.open?.addEventListener("click",openOverlay);e.close?.addEventListener("click",closeOverlay);e.albumTab?.addEventListener("click",()=>switchMode("album"));e.calendarTab?.addEventListener("click",()=>switchMode("calendar"));
    e.prevPage?.addEventListener("click",()=>{if(albumPage>0){albumPage-=1;renderAlbum();}});e.nextPage?.addEventListener("click",()=>{albumPage+=1;renderAlbum();});
    e.add?.addEventListener("click",()=>e.input.click());e.input?.addEventListener("change",event=>openPhotoRegistration(event.target.files));e.registerForm?.addEventListener("submit",savePhotoRegistration);$("huellaPhotoRegisterClose")?.addEventListener("click",closePhotoRegistration);$("huellaPhotoRegisterCancel")?.addEventListener("click",closePhotoRegistration);$("huellaViewerClose")?.addEventListener("click",closePhoto);$("huellaViewerSave")?.addEventListener("click",savePhoto);$("huellaViewerDelete")?.addEventListener("click",deletePhoto);
    e.prev?.addEventListener("click",()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);renderCalendar();});e.next?.addEventListener("click",()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);renderCalendar();});
    $("huellaAddDiary")?.addEventListener("click",()=>openEditor("diary"));$("huellaAddPlan")?.addEventListener("click",()=>openEditor("plan"));$("huellaEntryClose")?.addEventListener("click",closeEditor);e.form?.addEventListener("submit",saveEntry);e.entryDelete?.addEventListener("click",deleteText);
    window.HavenHuella={DB_NAME,STORE_NAME,getAllEntries,importEntries,clearEntries,render:renderAlbum};
})();
