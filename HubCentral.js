export class HubCentral extends Phaser.Scene {
    constructor() {
        super('HubCentral');
    }

    create() {
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;

        // Classe selecionada — começa nula, precisa escolher antes de entrar
        this.classeSelecionada = null;

        // ── TEXTOS FIXOS ──────────────────────────────────────────────────────

        this.add.text(centerX, centerY - 160, 'ACAMPAMENTO SUCATEIRO', {
            fontFamily: 'Arial', fontSize: '32px', color: '#00ff00', fontStyle: 'bold'
        }).setOrigin(0.5);

        this.add.text(centerX, centerY - 110, 'Área segura. Escolha sua classe antes de partir.', {
            fontFamily: 'Courier', fontSize: '16px', color: '#aaaaaa'
        }).setOrigin(0.5);

        // ── SELEÇÃO DE CLASSE ─────────────────────────────────────────────────

        this.add.text(centerX - 200, centerY - 40, '[ 1 ]  GUERREIRO', {
            fontFamily: 'Courier', fontSize: '22px', color: '#ff8800'
        }).setOrigin(0.5);

        this.add.text(centerX - 200, centerY, 'Corpo a corpo. Alta resistência.', {
            fontFamily: 'Courier', fontSize: '14px', color: '#888888'
        }).setOrigin(0.5);

        this.add.text(centerX + 200, centerY - 40, '[ 2 ]  MAGO', {
            fontFamily: 'Courier', fontSize: '22px', color: '#aa00ff'
        }).setOrigin(0.5);

        this.add.text(centerX + 200, centerY, 'Projéteis e área de efeito.', {
            fontFamily: 'Courier', fontSize: '14px', color: '#888888'
        }).setOrigin(0.5);

        // Texto que mostra qual classe está selecionada no momento
        // Começa vazio e atualiza ao pressionar 1 ou 2
        this.textoSelecionado = this.add.text(centerX, centerY + 80, 'Pressione [ 1 ] ou [ 2 ] para escolher', {
            fontFamily: 'Courier', fontSize: '18px', color: '#555555'
        }).setOrigin(0.5);

        // Instrução de confirmação — só aparece depois que uma classe for escolhida
        this.textoConfirmar = this.add.text(centerX, centerY + 130, '', {
            fontFamily: 'Courier', fontSize: '20px', color: '#ffff00'
        }).setOrigin(0.5);

        // ── INPUTS ────────────────────────────────────────────────────────────

        this.input.keyboard.on('keydown-ONE', () => this.selecionarClasse('guerreiro'));
        this.input.keyboard.on('keydown-TWO', () => this.selecionarClasse('mago'));

        // ENTER só funciona se uma classe foi escolhida
        this.input.keyboard.on('keydown-ENTER', () => {
            if (!this.classeSelecionada) return;
            this.scene.start('Loading', {
                destino: 'ExploracaoCombate',
                classe: this.classeSelecionada   // passa a classe para a próxima cena
            });
        });
    }

    // Atualiza a classe selecionada e o feedback visual
    selecionarClasse(classe) {
        this.classeSelecionada = classe;

        const nomes = { guerreiro: 'GUERREIRO', mago: 'MAGO' };
        const cores  = { guerreiro: '#ff8800',   mago: '#aa00ff' };

        this.textoSelecionado.setText('Classe selecionada: ' + nomes[classe])
            .setColor(cores[classe]);

        this.textoConfirmar.setText('Pressione [ ENTER ] para partir');
    }
}