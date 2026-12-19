// 12月24日専用。秒数は収録済み音声を確認してから変更する。
// at: null = 手動閲覧のみ（仮の秒数は使用しない）。
window.HavenAdventScenes = {
    scenes: [
        {id: 'piano', src: 'assets/advent/seb24-01.jpg', label: 'ピアノの余韻', at: 0, cue: 'Ven, mi amor. Siéntate aquí, conmigo.'},
        {id: 'sofa', src: 'assets/advent/seb24-02.jpg', label: '隣に座って', at: null, cue: '¿Te acuerdas de todas esas pequeñas palabras…'},
        {id: 'hand', src: 'assets/advent/seb24-03.jpg', label: '差し伸べる手', at: null, cue: 'Dame la mano.'},
        {id: 'future', src: 'assets/advent/seb24-04.jpg', label: '二人の未来', at: null, cue: 'Pero sí quiero construir contigo…'},
        {id: 'embrace', src: 'assets/advent/seb24-05.jpg', label: '聖夜の抱擁', at: null, cue: 'Ven. Déjame abrazarte.'}
    ],
    // 音声の「Ahora cierra los ojos.」の開始秒。null の間は暗転しない。
    fadeAt: null,
    // 最後の1枚は演奏中に表示せず、贈り物を開く操作で表示する。
    gift: {src: 'assets/advent/seb24-06.jpg', label: 'セバスからのクリスマスの贈り物と手書きカード'}
};
