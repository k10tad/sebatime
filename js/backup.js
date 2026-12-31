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
    let restoring=false,exporting=false;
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
    async function crcBlob(blob, progress){
        let crc=-1;
        const chunk=1024*1024;
        for(let offset=0;offset<blob.size;offset+=chunk){
            const bytes=new Uint8Array(await blob.slice(offset,offset+chunk).arrayBuffer());
            for(const byte of bytes){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^(0xEDB88320&-(crc&1));}
            progress?.(bytes.length);
        }
        return (crc^-1)>>>0;
    }
    async function createZip(files,progress){
        if(files.length>65535)throw new Error("ZIP形式のファイル数上限を超えています。");
        const local=[],central=[],time=stamp();let offset=0,done=0,total=files.reduce((sum,f)=>sum+(f.data instanceof Blob?f.data.size:f.data.byteLength),0);
        for(const file of files){
            const name=encoder.encode(file.name),data=file.data instanceof Blob?file.data:new Blob([file.data]),size=data.size;
            if(name.length>65535||size>0xffffffff)throw new Error("ZIP形式のファイルサイズ上限を超えています。");
            const crc=await crcBlob(data,n=>{done+=n;progress?.(done,total);});
            const head=concat([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(time.time),u16(time.date),u32(crc),u32(size),u32(size),u16(name.length),u16(0),name]);
            local.push(head,data);
            central.push(concat([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(time.time),u16(time.date),u32(crc),u32(size),u32(size),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]));
            offset+=head.length+size;if(offset>0xffffffff)throw new Error("ZIP形式の容量上限を超えています。");
        }
        const directory=concat(central);
        if(offset+directory.length+22>0xffffffff)throw new Error("ZIP形式の容量上限を超えています。");
        return new Blob([...local,directory,u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(directory.length),u32(offset),u16(0)],{type:"application/zip"});
    }
    async function parseZip(blob){
        const files=new Map(),headers=new Map();let offset=0;
        const broken=()=>{throw new Error("バックアップが壊れています。");};
        const read=async(start,length)=>{if(start+length>blob.size)broken();return new DataView(await blob.slice(start,start+length).arrayBuffer());};
        const readName=async(start,length)=>decoder.decode(await blob.slice(start,start+length).arrayBuffer());
        while(offset+30<=blob.size){
            const view=await read(offset,30);if(view.getUint32(0,true)!==0x04034b50)break;
            if(view.getUint16(8,true)!==0||view.getUint16(6,true)&9)throw new Error("非対応の圧縮方式です。");
            const crc=view.getUint32(14,true),size=view.getUint32(18,true),plain=view.getUint32(22,true),nameLength=view.getUint16(26,true),extra=view.getUint16(28,true);
            const nameStart=offset+30,dataStart=nameStart+nameLength+extra,dataEnd=dataStart+size;
            if(dataEnd>blob.size||plain!==size||!nameLength)broken();
            const name=await readName(nameStart,nameLength),data=blob.slice(dataStart,dataEnd);
            if(files.has(name)||await crcBlob(data)!==crc)broken();
            headers.set(name,{offset,size,crc});files.set(name,data);offset=dataEnd;
            setStatus(`バックアップを確認中… ${Math.floor(offset/blob.size*100)}%`);
        }
        if(!files.size)broken();
        const centralStart=offset,seen=new Set();
        while(offset+46<=blob.size){
            const view=await read(offset,46);if(view.getUint32(0,true)!==0x02014b50)break;
            const n=view.getUint16(28,true),extra=view.getUint16(30,true),comment=view.getUint16(32,true),end=offset+46+n+extra+comment;
            if(end>blob.size)broken();
            const name=await readName(offset+46,n),header=headers.get(name);
            if(!header||seen.has(name)||view.getUint16(10,true)!==0||view.getUint32(16,true)!==header.crc||view.getUint32(20,true)!==header.size||view.getUint32(24,true)!==header.size||view.getUint32(42,true)!==header.offset)broken();
            seen.add(name);offset=end;
        }
        const end=await read(offset,22);
        if(end.getUint32(0,true)!==0x06054b50||end.getUint16(4,true)!==0||end.getUint16(6,true)!==0||seen.size!==files.size||end.getUint16(8,true)!==files.size||end.getUint16(10,true)!==files.size||end.getUint32(12,true)!==offset-centralStart||end.getUint32(16,true)!==centralStart||offset+22+end.getUint16(20,true)!==blob.size)broken();
        return files;
    }
    async function exportBackup(){
        if(window.HavenRestoringBackup||exporting)return;
        if(!window.HavenHuella)return setStatus("Vestigioの準備が整っていません。","error");
        exporting=true;
        if($("restoreHavenBackup"))$("restoreHavenBackup").disabled=true;
        if($("exportHavenBackup"))$("exportHavenBackup").disabled=true;
        setStatus("バックアップを作成中…");
        try{
            const files=[],index=[],entries=await window.HavenHuella.getAllEntries();let photos=0;
            for(const entry of entries){
                const record={...entry,imageBlob:undefined};
                if(entry.imageBlob instanceof Blob){photos++;const name=`huella/images/${String(photos).padStart(4,"0")}-${entry.id}.bin`;files.push({name,data:entry.imageBlob});record.backupImage=name;record.mimeType=entry.imageBlob.type||entry.mimeType;}
                index.push(record);
            }
            const manifest={format:"haven-backup",version:1,app:"Haven",createdAt:new Date().toISOString(),huellaEntries:index.length,huellaPhotos:photos};
            files.unshift({name:"manifest.json",data:encoder.encode(JSON.stringify(manifest,null,2))},{name:"local-storage.json",data:encoder.encode(JSON.stringify(collectStorage(),null,2))},{name:"huella/index.json",data:encoder.encode(JSON.stringify(index,null,2))});
            const blob=await createZip(files,(done,total)=>setStatus(`バックアップを作成中… ${total?Math.floor(done/total*100):100}%`)),url=URL.createObjectURL(blob),a=document.createElement("a");
            a.href=url;a.download=`haven-backup-${new Date().toISOString().slice(0,10)}.zip`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
            setStatus(`保管完了。Vestigio ${index.length}件（写真${photos}枚）を保存しました。`,"success");
        }catch(error){console.error(error);setStatus(`バックアップを作成できませんでした。${error.message||""}`,"error");}finally{exporting=false;if($("restoreHavenBackup"))$("restoreHavenBackup").disabled=false;if($("exportHavenBackup"))$("exportHavenBackup").disabled=false;}
    }
    async function restoreBackup(file){
        if(!file||restoring||exporting||!confirm("現在のHavenデータをバックアップ内容で置き換えます。続けますか？"))return;
        restoring=true;window.HavenRestoringBackup=true;
        if($("restoreHavenBackup"))$("restoreHavenBackup").disabled=true;
        if($("exportHavenBackup"))$("exportHavenBackup").disabled=true;
        setStatus("バックアップを確認中…");
        let previousStorage=null;
        try{
            const files=await parseZip(file);
            const manifest=JSON.parse(await files.get("manifest.json")?.text());
            if(manifest?.format!=="haven-backup"||manifest.version!==1)throw new Error("Havenの対応するバックアップではありません。");
            const storage=JSON.parse(await files.get("local-storage.json")?.text()),index=JSON.parse(await files.get("huella/index.json")?.text());
            if(!storage||typeof storage!=="object"||Array.isArray(storage)||Object.values(storage).some(value=>typeof value!=="string")||!Array.isArray(index)||manifest.huellaEntries!==index.length)throw new Error("記録形式を確認できませんでした。");
            const ids=new Set(),images=new Set(),entries=[];
            for(const record of index){
                if(!record||typeof record.id!=="string"||!record.id||ids.has(record.id))throw new Error("Vestigioの記録が不正です。");
                if(["title","note","body","time","mimeType","fileName"].some(k=>record[k]!=null&&typeof record[k]!=="string"))throw new Error("Vestigioの記録形式が不正です。");
                if(record.dateKey&&(!/^\d{4}-\d{2}-\d{2}$/.test(record.dateKey)||!Number.isFinite(Date.parse(record.dateKey))||new Date(record.dateKey+"T00:00:00Z").toISOString().slice(0,10)!==record.dateKey))throw new Error("Vestigioの日付が不正です。");
                ids.add(record.id);const entry={...record};delete entry.backupImage;delete entry.imageBlob;
                if(record.backupImage){const image=files.get(record.backupImage);if(!/^huella\/images\/[^/]+$/.test(record.backupImage)||!image||!image.size||images.has(record.backupImage))throw new Error("Vestigioの画像が不足しています。");images.add(record.backupImage);entry.imageBlob=image.slice(0,image.size,record.mimeType||"application/octet-stream");}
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
