(function () {
    "use strict";

    const $ = id => document.getElementById(id);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const status = $("backupStatus");
    const localKeys = new Set([
        "havenSettings","haven_companion_start_date","havenAlarmTime","havenAlarmEnabled","havenAlarmLastTriggered",
        "havenAlarmSnoozeUntil","havenSleepStart","havenSleepStartedAt","havenLastSleepDuration","havenLastSleepDate",
        "havenSessionDate","havenWorkSeconds","havenBreakSeconds","havenSessionState","havenSessionLastTick",
        "sleepStartTime","lastSleepDuration","lastSleepDate",
        "todayFocusSeconds","yesterdayFocusSeconds","pomodoroCount","savedDate","sebasMemories","moodLog","todayMood","todayMoodDate"
    ]);

    function setStatus(message, kind="") { if(status){status.textContent=message;status.dataset.kind=kind;} }
    const isAppKey=key=>key&&(key.startsWith("haven")||localKeys.has(key));
    let restoring=false;
    function replaceStorage(data) {
        [...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).filter(isAppKey).forEach(key=>localStorage.removeItem(key));
        Object.entries(data).forEach(([key,value])=>{if(isAppKey(key))localStorage.setItem(key,value);});
    }
    function collectStorage() {
        const data={};
        for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&(key.startsWith("haven")||localKeys.has(key)))data[key]=localStorage.getItem(key);}
        return data;
    }
    function crc32(bytes){let crc=-1;for(const byte of bytes){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^(0xEDB88320&-(crc&1));}return(crc^-1)>>>0;}
    const u16=n=>new Uint8Array([n&255,n>>>8&255]);
    const u32=n=>new Uint8Array([n&255,n>>>8&255,n>>>16&255,n>>>24&255]);
    function concat(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return out;}
    function stamp(){const d=new Date(),year=Math.max(1980,d.getFullYear());return{time:d.getHours()<<11|d.getMinutes()<<5|Math.floor(d.getSeconds()/2),date:(year-1980)<<9|(d.getMonth()+1)<<5|d.getDate()};}
    function createZip(files){
        const local=[],central=[],time=stamp();let offset=0;
        for(const file of files){
            const name=encoder.encode(file.name),data=file.data instanceof Uint8Array?file.data:new Uint8Array(file.data),crc=crc32(data);
            const head=concat([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(time.time),u16(time.date),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name]);
            local.push(head,data);
            central.push(concat([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(time.time),u16(time.date),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]));
            offset+=head.length+data.length;
        }
        const directory=concat(central);
        return concat([...local,directory,u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(directory.length),u32(offset),u16(0)]);
    }
    function parseZip(bytes){
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map(),headers=new Map();let offset=0;
        const broken=()=>{throw new Error("バックアップが壊れています。");};
        while(offset+30<=bytes.length&&view.getUint32(offset,true)===0x04034b50){
            if(view.getUint16(offset+8,true)!==0||view.getUint16(offset+6,true)&9)throw new Error("非対応の圧縮方式です。");
            const crc=view.getUint32(offset+14,true),size=view.getUint32(offset+18,true),plain=view.getUint32(offset+22,true),nameLength=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
            const nameStart=offset+30,dataStart=nameStart+nameLength+extra,dataEnd=dataStart+size;
            if(dataEnd>bytes.length||plain!==size||!nameLength)broken();
            const name=decoder.decode(bytes.slice(nameStart,nameStart+nameLength)),data=bytes.slice(dataStart,dataEnd);
            if(files.has(name)||crc32(data)!==crc)broken();
            headers.set(name,{offset,size,crc});files.set(name,data);offset=dataEnd;
        }
        if(!files.size)broken();
        const centralStart=offset,seen=new Set();
        while(offset+46<=bytes.length&&view.getUint32(offset,true)===0x02014b50){
            const n=view.getUint16(offset+28,true),extra=view.getUint16(offset+30,true),comment=view.getUint16(offset+32,true),end=offset+46+n+extra+comment;
            if(end>bytes.length)broken();
            const name=decoder.decode(bytes.slice(offset+46,offset+46+n)),header=headers.get(name);
            if(!header||seen.has(name)||view.getUint16(offset+10,true)!==0||view.getUint32(offset+16,true)!==header.crc||view.getUint32(offset+20,true)!==header.size||view.getUint32(offset+24,true)!==header.size||view.getUint32(offset+42,true)!==header.offset)broken();
            seen.add(name);offset=end;
        }
        if(offset+22>bytes.length||view.getUint32(offset,true)!==0x06054b50||view.getUint16(offset+4,true)!==0||view.getUint16(offset+6,true)!==0||seen.size!==files.size||view.getUint16(offset+8,true)!==files.size||view.getUint16(offset+10,true)!==files.size||view.getUint32(offset+12,true)!==offset-centralStart||view.getUint32(offset+16,true)!==centralStart||offset+22+view.getUint16(offset+20,true)!==bytes.length)broken();
        return files;
    }
    async function exportBackup(){
        if(window.HavenRestoringBackup)return;
        if(!window.HavenHuella)return setStatus("Vestigioの準備が整っていません。","error");
        setStatus("バックアップを作成中…");
        try{
            const files=[],index=[],entries=await window.HavenHuella.getAllEntries();let photos=0;
            for(const entry of entries){
                const record={...entry,imageBlob:undefined};
                if(entry.imageBlob instanceof Blob){photos++;const name=`huella/images/${String(photos).padStart(4,"0")}-${entry.id}.bin`;files.push({name,data:new Uint8Array(await entry.imageBlob.arrayBuffer())});record.backupImage=name;record.mimeType=entry.imageBlob.type||entry.mimeType;}
                index.push(record);
            }
            const manifest={format:"haven-backup",version:1,app:"Haven",createdAt:new Date().toISOString(),huellaEntries:index.length,huellaPhotos:photos};
            files.unshift({name:"manifest.json",data:encoder.encode(JSON.stringify(manifest,null,2))},{name:"local-storage.json",data:encoder.encode(JSON.stringify(collectStorage(),null,2))},{name:"huella/index.json",data:encoder.encode(JSON.stringify(index,null,2))});
            const blob=new Blob([createZip(files)],{type:"application/zip"}),url=URL.createObjectURL(blob),a=document.createElement("a");
            a.href=url;a.download=`haven-backup-${new Date().toISOString().slice(0,10)}.zip`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
            setStatus(`保管完了。Vestigio ${index.length}件（写真${photos}枚）を保存しました。`,"success");
        }catch(error){console.error(error);setStatus("バックアップを作成できませんでした。","error");}
    }
    async function restoreBackup(file){
        if(!file||restoring||!confirm("現在のHavenデータをバックアップ内容で置き換えます。続けますか？"))return;
        restoring=true;window.HavenRestoringBackup=true;
        if($("restoreHavenBackup"))$("restoreHavenBackup").disabled=true;
        if($("exportHavenBackup"))$("exportHavenBackup").disabled=true;
        setStatus("バックアップを確認中…");
        let previousStorage=null;
        try{
            const files=parseZip(new Uint8Array(await file.arrayBuffer()));
            const manifest=JSON.parse(decoder.decode(files.get("manifest.json")||new Uint8Array()));
            if(manifest?.format!=="haven-backup"||manifest.version!==1)throw new Error("Havenの対応するバックアップではありません。");
            const storage=JSON.parse(decoder.decode(files.get("local-storage.json"))),index=JSON.parse(decoder.decode(files.get("huella/index.json")));
            if(!storage||typeof storage!=="object"||Array.isArray(storage)||Object.values(storage).some(value=>typeof value!=="string")||!Array.isArray(index)||manifest.huellaEntries!==index.length)throw new Error("記録形式を確認できませんでした。");
            const ids=new Set(),images=new Set(),entries=[];
            for(const record of index){
                if(!record||typeof record.id!=="string"||!record.id||ids.has(record.id))throw new Error("Vestigioの記録が不正です。");
                if(["title","note","body","time","mimeType","fileName"].some(k=>record[k]!=null&&typeof record[k]!=="string"))throw new Error("Vestigioの記録形式が不正です。");
                if(record.dateKey&&(!/^\d{4}-\d{2}-\d{2}$/.test(record.dateKey)||!Number.isFinite(Date.parse(record.dateKey))||new Date(record.dateKey+"T00:00:00Z").toISOString().slice(0,10)!==record.dateKey))throw new Error("Vestigioの日付が不正です。");
                ids.add(record.id);const entry={...record};delete entry.backupImage;delete entry.imageBlob;
                if(record.backupImage){const image=files.get(record.backupImage);if(!/^huella\/images\/[^/]+$/.test(record.backupImage)||!image||!image.length||images.has(record.backupImage))throw new Error("Vestigioの画像が不足しています。");images.add(record.backupImage);entry.imageBlob=new Blob([image],{type:record.mimeType||"application/octet-stream"});}
                entry.entryType=entry.entryType||(entry.imageBlob?"memory":"diary");
                if(!["memory","diary","plan"].includes(entry.entryType)||(entry.entryType==="memory"&&!entry.imageBlob)||(entry.entryType!=="memory"&&entry.imageBlob))throw new Error("Vestigioの記録が不正です。");
                entries.push(entry);
            }
            if(manifest.huellaPhotos!==images.size)throw new Error("Vestigioの画像数が一致しません。");
            // A final request within the IndexedDB transaction applies storage only
            // after every image write succeeds. Any failure aborts the entire transaction.
            await window.HavenHuella.importEntries(entries,{replace:true,render:false,beforeCommit:()=>{
                previousStorage=collectStorage();window.HavenRestoringBackup=true;replaceStorage(storage);
            }});
            setStatus("復元完了。再読み込みします。","success");location.reload();
        }catch(error){
            console.error(error);
            let recovered=true;
            if(previousStorage)try{replaceStorage(previousStorage);}catch(rollbackError){recovered=false;console.error(rollbackError);}
            window.HavenRestoringBackup=false;restoring=false;
            if($("restoreHavenBackup"))$("restoreHavenBackup").disabled=false;
            if($("exportHavenBackup"))$("exportHavenBackup").disabled=false;
            setStatus(recovered?`復元できませんでした。元の記録は保持されました。${error.message||""}`:"復元の中断後に設定を戻せませんでした。バックアップを保存したまま、再読み込みせず確認してください。","error");
        }
    }
    for(const name of ["click","keydown","submit","input","change"])document.addEventListener(name,event=>{if(!window.HavenRestoringBackup)return;event.preventDefault();event.stopImmediatePropagation();},true);
    $("exportHavenBackup")?.addEventListener("click",exportBackup);
    $("restoreHavenBackup")?.addEventListener("click",()=>$("havenBackupFile")?.click());
    $("havenBackupFile")?.addEventListener("change",event=>{const file=event.target.files?.[0];event.target.value="";restoreBackup(file);});
})();
