export class MainMenu extends Phaser.Scene {
    constructor() {
        super('MainMenu');
    }

    create() {
        // Calcula o centro exato da tela dinamicamente
        const centerX = this.cameras.main.width / 2;
        const centerY = this.cameras.main.height / 2;

        this.add.text(centerX, centerY - 50, 'PROJETO NEON', { 
            fontFamily: 'Arial', fontSize: '48px', color: '#00ffff', fontStyle: 'bold' 
        }).setOrigin(0.5); // O origin 0.5 garante que o "pivô" do texto fique no meio dele

        const startText = this.add.text(centerX, centerY + 50, 'Pressione ESPAÇO para Iniciar', { 
            fontFamily: 'Arial', fontSize: '24px', color: '#ffffff' 
        }).setOrigin(0.5);

        // Animação de piscar
        this.tweens.add({
            targets: startText,
            alpha: 0,
            duration: 800,
            yoyo: true,
            repeat: -1
        });

        this.input.keyboard.once('keydown-SPACE', () => {
            this.scene.start('Loading', { destino: 'HubCentral' });
        });
    }
}