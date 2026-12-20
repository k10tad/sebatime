// 12/24 完成ミックス音源（300.67秒）用の画像タイムライン。
// at は再生位置（秒）。波形の間と原稿の長さから推定した暫定値。
// 聴取・文字照合は未実施。実際の台詞に合わせて必要なら微調整。
// 既存の seb24-01〜06.jpg は名前を変更せず、追加素材がない場面の代替画像にも使用。
window.HavenAdventScenes = {
    scenes: [
        {id:'piano', src:'assets/advent/seb24-01.jpg', label:'オープニング', at:0, cue:'Rei, ven aquí. He terminado de tocar.'},
        {id:'sofa', src:'assets/advent/seb24-cocoa.jpg', fallbacks:['assets/advent/seb24-02.jpg'], label:'ココア', at:8.8, cue:'Aquí tienes tu chocolate. Ten cuidado, todavía está caliente.'},
        {id:'hand', src:'assets/advent/seb24-rings.jpg', fallbacks:['assets/advent/seb24-03.jpg'], label:'婚約指輪', at:27.7, cue:'Rei, dame la mano un momento.'},
        {id:'memory1', src:'assets/advent/seb24-memory-01.jpg', fallbacks:['assets/advent/seb24-04.jpg'], label:'思い出', at:41.9, cue:'A veces me sorprende pensar en todas las cosas que hemos vivido juntos.'},
        {id:'memory2', src:'assets/advent/seb24-memory-02.jpg', label:'思い出', at:46.3, cue:'Nuestras conversaciones interminables, los viajes, las noches leyendo cada uno su libro, aquella vez que bailamos descalzos…'},
        {id:'memory3', src:'assets/advent/seb24-memory-03.jpg', label:'思い出', at:55.8, cue:'Y todas esas ocasiones en las que has conseguido hacerme reír cuando pretendía mantenerme serio.'},
        {id:'confession', src:'assets/advent/seb24-04.jpg', label:'愛の告白', at:66.4, cue:'¿Sabes, Rei?'},
        {id:'future', src:'assets/advent/seb24-05.jpg', label:'余生を、未来と呼びたい', at:227.2, cue:'Rei, quiero llamar futuro a todos los años que te quedan por vivir.'},
        {id:'dance', src:'assets/advent/seb24-dance.jpg', fallbacks:['assets/advent/seb24-03.jpg'], label:'裸足のワルツ', at:255.9, cue:'¿Bailamos?'},
        {id:'french', src:'assets/advent/seb24-05.jpg', label:'フランス語の告白', at:272.1, cue:'Je t’aime.'}
    ],
    // 「最後のキス」：音声の最後に入るキスの演出に合わせて暗転を開始。
    fadeAt: 296.1,
    fadeCue: 'Todavía no he terminado de besarte.',
    // 効果音とBGMは、ボイスに直接ミックスしても、任意の別音源にしてもよい。
    // 別音源の場合、ボイスと同じ開始点・長さに調整した完成済み音源を1つ使用する。
    // 2026年完成版のボイスはBGM・効果音込み。二重再生防止のため必ずfalseのまま。
    soundtrack: {
        enabled:false,
        src:'voice/advent/adv_seb24_soundtrack.mp3',
        volume:0.28,
        cues:[
            {scene:'piano', description:'ピアノの音'},
            {scene:'sofa', description:'ピアノの余韻を静かにフェード'},
            {scene:'confession', description:'静かな弦楽器'},
            {scene:'future', description:'「余生を、未来と呼ぶ」のインストゥルメンタル'},
            {scene:'dance', description:'ワルツ'},
            {scene:'french', description:'音楽を絞る'},
            {scene:'fade', description:'衣擦れ、静かなリップ音。最後に静寂'}
        ]
    },
    gift:{src:'assets/advent/seb24-06.jpg', label:'セバスからのクリスマスの贈り物と手書きカード'}
};
