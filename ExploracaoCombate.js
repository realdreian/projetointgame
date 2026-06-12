/**
 * @file ExploracaoCombate.js
 * @description Cena de exploração e combate do jogo (Estado 4 da FSM).
 *
 * Fluxo de entrada: HubCentral → Loading → ExploracaoCombate
 * Fluxo de saída:  ESC → Loading → HubCentral
 *
 * Mecânicas do MVP:
 *  - Mundo 2000×2000 px com câmera suave seguindo o jogador
 *  - Dois classes jogáveis: Guerreiro (corpo a corpo) e Mago (projétil + área)
 *  - Inimigos com 3 HP e barra de vida flutuante
 *  - Moedas com spawn seguro e respawn automático
 *  - Encostar em inimigo reinicia a cena mantendo a classe escolhida
 *
 * Controles:
 *  - Setas       → mover
 *  - ESPAÇO      → Guerreiro: ataque corpo a corpo | Mago: disparar projétil
 *  - X           → Mago: área de efeito (cooldown 3s)
 *  - ESC         → voltar ao HubCentral
 *
 * Correções Phaser 4 aplicadas:
 *  - staticGroup().create() substituído por add.rectangle() + physics.add.existing(rect, true)
 *  - add.circle() substituído por add.rectangle() (corpos arcade não funcionam em círculos)
 *  - refreshBody() removido (não existe no Phaser 4)
 */

export class ExploracaoCombate extends Phaser.Scene {

    constructor() {
        super('ExploracaoCombate');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // INIT — roda antes do create(), recebe dados da cena anterior
    // ─────────────────────────────────────────────────────────────────────────

    init(data) {
        // Recebe a classe escolhida no HubCentral via scene.start('Loading', { classe })
        // Em caso de restart (hitEnemy), a classe é repassada para não perder a seleção
        // Fallback para 'guerreiro' previne crash se a cena for iniciada sem dados
        this.classe = data?.classe || 'guerreiro';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CREATE — roda uma única vez ao entrar na cena
    // ─────────────────────────────────────────────────────────────────────────

    create() {

        // ── 1. LIMITES DO MUNDO FÍSICO ────────────────────────────────────────
        // Define a área jogável como 2000×2000 px.
        // Corpos com setCollideWorldBounds(true) não ultrapassam esse limite.
        this.physics.world.setBounds(0, 0, 2000, 2000);


        // ── 2. ESTADO DE COMBATE ──────────────────────────────────────────────

        /** @type {number} Pontuação acumulada nesta sessão. */
        this.score = 0;

        /** @type {string} Última direção de movimento ('right','left','up','down'). */
        // Usada para orientar o ataque na direção correta
        this.direcao = 'right';

        /** @type {number} Timestamp do último ataque principal (ms). */
        this.lastAttack = 0;

        /** @type {number} Timestamp do último uso de área de efeito do Mago (ms). */
        this.lastAreaEfeito = 0;


        // ── 3. HUD ────────────────────────────────────────────────────────────
        // setScrollFactor(0) prende o elemento na tela independente da câmera.

        // Nome da classe no canto superior esquerdo
        const nomeClasse  = this.classe === 'guerreiro' ? 'GUERREIRO' : 'MAGO';
        const corClasse   = this.classe === 'guerreiro' ? '#ff8800'   : '#aa00ff';
        this.add.text(10, 10, 'CLASSE: ' + nomeClasse, {
            color: corClasse, fontSize: '16px', fontFamily: 'Courier'
        }).setScrollFactor(0);

        // Instrução de ataque específica para a classe ativa
        const instrucao = this.classe === 'guerreiro'
            ? 'ESPAÇO: atacar'
            : 'ESPAÇO: projétil   X: área';
        this.add.text(10, 30, instrucao, {
            color: '#aaaaaa', fontSize: '13px', fontFamily: 'Courier'
        }).setScrollFactor(0);

        /** @type {Phaser.GameObjects.Text} Placar de moedas. */
        this.scoreText = this.add.text(10, 50, 'DADOS COLETADOS: 0', {
            color: '#ffff00', fontSize: '18px', fontFamily: 'Courier'
        }).setScrollFactor(0);

        // Texto de cooldown da área do Mago (só visível para o Mago)
        /** @type {Phaser.GameObjects.Text} Indicador de cooldown da área. */
        this.textoAreaCooldown = this.add.text(10, 75, '', {
            color: '#aa00ff', fontSize: '13px', fontFamily: 'Courier'
        }).setScrollFactor(0);

        // ESC: volta ao Hub passando o destino para o Loading
        this.add.text(10, this.cameras.main.height - 25, 'ESC: voltar ao Hub', {
            color: '#555555', fontSize: '13px', fontFamily: 'Courier'
        }).setScrollFactor(0);


        // ── 4. JOGADOR ────────────────────────────────────────────────────────
        // Configurações visuais e de velocidade variam por classe.

        const configClasse = {
            guerreiro: { cor: 0xff8800, velocidade: 280 }, // laranja, mais lento e pesado
            mago:      { cor: 0xaa00ff, velocidade: 320 }, // roxo, mais ágil
        };
        const cfg = configClasse[this.classe];

        /** @type {Phaser.GameObjects.Rectangle} Representação visual do jogador. */
        this.player = this.add.rectangle(1000, 1000, 40, 40, cfg.cor);
        this.physics.add.existing(this.player); // corpo dinâmico
        this.player.body.setCollideWorldBounds(true);

        /** @type {number} Velocidade de movimento do jogador em px/s. */
        this.velocidadeJogador = cfg.velocidade;


        // ── 5. OBSTÁCULOS ESTÁTICOS ───────────────────────────────────────────
        // add.rectangle() + physics.add.existing(rect, true) = obstáculo estático.
        // true no segundo parâmetro = corpo que não se move.
        //
        // Layout do mapa (centro = 1000, 1000):
        //
        //      [── viga superior (1000, 850) ──]
        //      |                               |
        // [pilar esq (800,1000)]     [pilar dir (1200,1000)]
        //      |                               |
        //      [── viga inferior (1000,1150) ──]
        //
        // + ruínas cinzas espalhadas para dar sensação de exploração.

        /** @type {Phaser.GameObjects.Rectangle[]} Todos os obstáculos do mapa. */
        this.obstacles = [];

        const obstacleData = [
            // Estrutura central magenta
            { x: 600,  y: 1000, w: 40,  h: 200, cor: 0xff00ff },
            { x: 1200, y: 1000, w: 40,  h: 200, cor: 0xff00ff },
            { x: 1000, y: 850,  w: 300, h: 40,  cor: 0xff00ff },
            { x: 1000, y: 1150, w: 300, h: 40,  cor: 0xff00ff },
            // Ruínas cinzas para exploração
            { x: 300,  y: 400,  w: 150, h: 150, cor: 0x555555 },
            { x: 1600, y: 1500, w: 200, h: 80,  cor: 0x555555 },
            { x: 400,  y: 1600, w: 80,  h: 250, cor: 0x555555 },
            { x: 1500, y: 400,  w: 120, h: 120, cor: 0x555555 },
        ];

        obstacleData.forEach(({ x, y, w, h, cor }) => {
            const rect = this.add.rectangle(x, y, w, h, cor);
            this.physics.add.existing(rect, true); // true = estático
            this.obstacles.push(rect);
        });


        // ── 6. INIMIGOS ───────────────────────────────────────────────────────
        // Criados via helper criarInimigo() que encapsula HP e barra de vida.

        /** @type {Phaser.Physics.Arcade.Group} Grupo de inimigos ativos. */
        this.enemies = this.physics.add.group();

        const enemy1 = this.criarInimigo(500, 500);
        enemy1.body.setVelocity(180, 220); // diagonal positiva
        this.enemies.add(enemy1);

        const enemy2 = this.criarInimigo(1500, 1500);
        enemy2.body.setVelocity(-220, -180); // diagonal negativa
        this.enemies.add(enemy2);

        const enemy3 = this.criarInimigo(300, 1700);
        enemy3.body.setVelocity(200, -160);
        this.enemies.add(enemy3);


        // ── 7. PROJÉTEIS (Mago) ───────────────────────────────────────────────
        // Grupo vazio que recebe projéteis criados em atirarMago().
        // O overlap com inimigos é registrado aqui e vale para todos os projéteis futuros.

        /** @type {Phaser.Physics.Arcade.Group} Projéteis do Mago. */
        this.projectiles = this.physics.add.group();

        // Registra overlap global: qualquer projétil que toque qualquer inimigo
        this.physics.add.overlap(this.projectiles, this.enemies, (proj, enemy) => {
            proj.destroy(); // remove o projétil
            this.danificarInimigo(enemy, 1); // aplica 1 de dano
        });


        // ── 8. ITENS COLETÁVEIS ───────────────────────────────────────────────

        /** @type {Phaser.Physics.Arcade.Group} Moedas coletáveis. */
        this.items = this.physics.add.group();
        this.spawnItems(); // popula o mapa na abertura da cena


        // ── 9. CÂMERA ─────────────────────────────────────────────────────────
        // centerOn antes de startFollow evita o "voo do canto" no primeiro frame.
        this.cameras.main.setBounds(0, 0, 2000, 2000);
        this.cameras.main.centerOn(this.player.x, this.player.y);
        // lerp 0.08 = mais responsivo que 0.05, bom para combate
        this.cameras.main.startFollow(this.player, true, 0.08, 0.08);


        // ── 10. COLISÕES E OVERLAPS ───────────────────────────────────────────

        this.obstacles.forEach(obs => {
            this.physics.add.collider(this.player, obs);  // jogador bate na parede
            this.physics.add.collider(this.enemies, obs); // inimigos batem na parede
            this.physics.add.collider(this.projectiles, obs, (proj) => {
                proj.destroy(); // projétil é destruído ao bater em parede
            });
        });

        // Coleta de moeda: overlap (não bloqueia)
        this.physics.add.overlap(this.player, this.items, this.collectItem, null, this);

        // Toque em inimigo: letal para o jogador
        this.physics.add.collider(this.player, this.enemies, this.hitEnemy, null, this);


        // ── 11. CONTROLES ─────────────────────────────────────────────────────

        /** @type {Phaser.Types.Input.Keyboard.CursorKeys} Teclas de seta. */
        this.cursors = this.input.keyboard.createCursorKeys();

        /** @type {Phaser.Input.Keyboard.Key} Tecla de ataque principal. */
        this.teclaAtaque = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

        /** @type {Phaser.Input.Keyboard.Key} Tecla de área de efeito (Mago). */
        this.teclaArea = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.X);

        this.input.keyboard.once('keydown-ESC', () => {
            this.scene.start('Loading', { destino: 'HubCentral' });
        });
    }


    // ─────────────────────────────────────────────────────────────────────────
    // UPDATE — loop principal ~60×/segundo
    // ─────────────────────────────────────────────────────────────────────────

    update() {

        // ── MOVIMENTO ─────────────────────────────────────────────────────────
        // Velocidade zerada a cada frame para parar instantaneamente ao soltar a tecla.
        this.player.body.setVelocity(0);

        if (this.cursors.left.isDown) {
            this.player.body.setVelocityX(-this.velocidadeJogador);
            this.direcao = 'left'; // atualiza direção para os ataques
        } else if (this.cursors.right.isDown) {
            this.player.body.setVelocityX(this.velocidadeJogador);
            this.direcao = 'right';
        }

        if (this.cursors.up.isDown) {
            this.player.body.setVelocityY(-this.velocidadeJogador);
            this.direcao = 'up';
        } else if (this.cursors.down.isDown) {
            this.player.body.setVelocityY(this.velocidadeJogador);
            this.direcao = 'down';
        }

        // ── ATAQUES ───────────────────────────────────────────────────────────
        // Phaser.Input.Keyboard.JustDown = dispara só no frame em que a tecla é pressionada,
        // evitando que segurar o botão dispare múltiplos ataques por frame.

        if (Phaser.Input.Keyboard.JustDown(this.teclaAtaque)) {
            if (this.classe === 'guerreiro') {
                this.atacarGuerreiro();
            } else {
                this.atirarMago();
            }
        }

        // Área de efeito exclusiva do Mago
        if (this.classe === 'mago' && Phaser.Input.Keyboard.JustDown(this.teclaArea)) {
            this.areaEfeitoMago();
        }

        // ── BARRAS DE VIDA DOS INIMIGOS ───────────────────────────────────────
        // Redesenhadas a cada frame para seguir a posição atual do inimigo.
        this.enemies.getChildren().forEach(enemy => {
            this.desenharHpBar(enemy);
        });

        // ── COOLDOWN DA ÁREA (feedback visual) ────────────────────────────────
        if (this.classe === 'mago') {
            const restante = Math.max(0, 3000 - (this.time.now - this.lastAreaEfeito));
            this.textoAreaCooldown.setText(
                restante > 0 ? 'ÁREA: ' + (restante / 1000).toFixed(1) + 's' : 'ÁREA: pronto'
            );
        }
    }


    // ─────────────────────────────────────────────────────────────────────────
    // MÉTODOS DE CRIAÇÃO
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Cria um inimigo completo: retângulo vermelho + corpo físico + HP + barra de vida.
     * Centraliza a criação para evitar repetição de código.
     *
     * @param {number} x - Posição horizontal inicial.
     * @param {number} y - Posição vertical inicial.
     * @returns {Phaser.GameObjects.Rectangle} O inimigo criado.
     */
    criarInimigo(x, y) {
        const enemy = this.add.rectangle(x, y, 30, 30, 0xff0000);
        this.physics.add.existing(enemy); // corpo dinâmico

        enemy.body
            .setBounce(1)               // quica sem perder energia
            .setCollideWorldBounds(true); // quica nas bordas do mapa

        // HP armazenado diretamente no objeto do inimigo
        enemy.hp    = 3;
        enemy.hpMax = 3;

        // Graphics para a barra de vida — desenhada em desenharHpBar()
        enemy.hpBar = this.add.graphics();

        return enemy;
    }

    /**
     * Cria até 4 moedas amarelas em posições seguras do mapa.
     * Posições são embaralhadas e verificadas contra a distância dos inimigos.
     */
    spawnItems() {
        const safePositions = [
            { x: 200,  y: 200  },
            { x: 1000, y: 200  },
            { x: 1800, y: 200  },
            { x: 200,  y: 700  },
            { x: 1800, y: 700  },
            { x: 200,  y: 1300 },
            { x: 1800, y: 1300 },
            { x: 200,  y: 1800 },
            { x: 1000, y: 1800 },
            { x: 1800, y: 1800 },
        ];

        Phaser.Utils.Array.Shuffle(safePositions);

        let moedasCriadas = 0;

        for (let i = 0; i < safePositions.length && moedasCriadas < 4; i++) {
            const pos = safePositions[i];
            let muitoPerto = false;

            this.enemies.getChildren().forEach(enemy => {
                const dist = Phaser.Math.Distance.Between(pos.x, pos.y, enemy.x, enemy.y);
                if (dist < 120) muitoPerto = true;
            });

            if (!muitoPerto) {
                const coin = this.add.rectangle(pos.x, pos.y, 20, 20, 0xffff00);
                this.physics.add.existing(coin, false);
                this.items.add(coin);
                moedasCriadas++;
            }
        }
    }


    // ─────────────────────────────────────────────────────────────────────────
    // SISTEMA DE COMBATE
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ataque corpo a corpo do Guerreiro.
     * Cria uma hitbox na frente do jogador baseada na última direção de movimento.
     * Aplica 1 de dano em inimigos tocados. Cooldown: 400ms.
     */
    atacarGuerreiro() {
        if (this.time.now - this.lastAttack < 400) return; // respeita cooldown
        this.lastAttack = this.time.now;

        // Offsets e dimensões da hitbox por direção
        const config = {
            right: { dx:  35, dy:   0, w: 50, h: 40 },
            left:  { dx: -35, dy:   0, w: 50, h: 40 },
            up:    { dx:   0, dy: -35, w: 40, h: 50 },
            down:  { dx:   0, dy:  35, w: 40, h: 50 },
        };
        const c = config[this.direcao];

        // Retângulo laranja semi-transparente indica visualmente o golpe
        const hitbox = this.add.rectangle(
            this.player.x + c.dx,
            this.player.y + c.dy,
            c.w, c.h, 0xffaa00
        );
        hitbox.setAlpha(0.5); // semi-transparente para indicar a área do golpe
        this.physics.add.existing(hitbox, false);

        // Overlap: hitbox vs inimigos
        // Cria uma lista vazia dentro da hitbox para lembrar quem já apanhou
        hitbox.inimigosAtingidos = []; 

        // Overlap: hitbox vs inimigos
        this.physics.add.overlap(hitbox, this.enemies, (hb, enemy) => {
            // Se o inimigo NÃO estiver na lista de quem já apanhou...
            if (!hb.inimigosAtingidos.includes(enemy)) {
                this.danificarInimigo(enemy, 1); // Dá o dano
                hb.inimigosAtingidos.push(enemy); // Coloca ele na lista!
            }
        });
                // Hitbox some após 150ms (duração visual do golpe)
        this.time.delayedCall(150, () => {
            if (hitbox && hitbox.active) hitbox.destroy();
        });
    }

    /**
     * Dispara um projétil roxo na direção atual do Mago.
     * O projétil viaja em linha reta, destrói-se ao tocar inimigo ou parede.
     * Cooldown: 300ms.
     */
    atirarMago() {
        if (this.time.now - this.lastAttack < 300) return;
        this.lastAttack = this.time.now;

        // Velocidade do projétil por direção (px/s)
        const velocidades = {
            right: { vx:  500, vy:    0 },
            left:  { vx: -500, vy:    0 },
            up:    { vx:    0, vy: -500 },
            down:  { vx:    0, vy:  500 },
        };
        const vel = velocidades[this.direcao];

        const proj = this.add.rectangle(this.player.x, this.player.y, 12, 12, 0xdd00ff);
        this.physics.add.existing(proj, false);
        proj.body.setVelocity(vel.vx, vel.vy);

        this.projectiles.add(proj); // adiciona ao grupo — overlap já está registrado no create()

        // Auto-destruição após 2s para não acumular objetos fora da tela
        this.time.delayedCall(2000, () => {
            if (proj && proj.active) proj.destroy();
        });
    }

    /**
     * Área de efeito do Mago: retângulo grande centrado no jogador que
     * aplica 1 de dano a todos os inimigos dentro da área.
     * Cooldown: 3 segundos.
     */
    areaEfeitoMago() {
        if (this.time.now - this.lastAreaEfeito < 3000) return;
        this.lastAreaEfeito = this.time.now;

        // Retângulo visual da área — semi-transparente roxo
        const area = this.add.rectangle(this.player.x, this.player.y, 180, 180, 0xaa00ff);
        area.setAlpha(0.3);
        this.physics.add.existing(area, false);

        // Verifica sobreposição com cada inimigo manualmente para evitar
        // múltiplos disparos do overlap no mesmo frame
        this.enemies.getChildren().forEach(enemy => {
            if (Phaser.Geom.Intersects.RectangleToRectangle(
                area.getBounds(), enemy.getBounds()
            )) {
                this.danificarInimigo(enemy, 1);
            }
        });

        // Área desaparece após 300ms
        this.time.delayedCall(300, () => {
            if (area && area.active) area.destroy();
        });
    }

    /**
     * Aplica dano a um inimigo, atualiza a barra de vida e destrói se HP chegar a 0.
     *
     * @param {Phaser.GameObjects.Rectangle} enemy - O inimigo alvo.
     * @param {number} dano - Quantidade de HP a reduzir.
     */
    danificarInimigo(enemy, dano) {
        if (!enemy || !enemy.active) return; // inimigo já pode ter sido destruído

        enemy.hp -= dano;
        this.desenharHpBar(enemy); // redesenha imediatamente após o dano

        if (enemy.hp <= 0) {
            enemy.hpBar.destroy(); // remove a barra de vida antes de destruir o inimigo
            enemy.destroy();
        }
    }

    /**
     * Desenha a barra de HP acima do inimigo usando Graphics.
     * Chamada a cada frame em update() e após cada dano.
     *
     * Estrutura visual:
     *   [████████░░]  ← barra vermelha proporcional ao HP restante
     *    fundo cinza escuro atrás
     *
     * @param {Phaser.GameObjects.Rectangle} enemy - Inimigo dono da barra.
     */
    desenharHpBar(enemy) {
        if (!enemy || !enemy.active || !enemy.hpBar) return;

        const bar     = enemy.hpBar;
        const largura = 30; // largura total da barra em px
        const altura  = 5;
        const x       = enemy.x - largura / 2; // centraliza acima do inimigo
        const y       = enemy.y - 24;          // posição acima do retângulo 30px

        bar.clear(); // limpa o frame anterior antes de redesenhar

        // Fundo da barra (cinza escuro)
        bar.fillStyle(0x333333);
        bar.fillRect(x, y, largura, altura);

        // Preenchimento proporcional ao HP restante
        const proporcao = enemy.hp / enemy.hpMax; // 0.0 a 1.0
        bar.fillStyle(0xff3333); // vermelho vivo
        bar.fillRect(x, y, largura * proporcao, altura);
    }


    // ─────────────────────────────────────────────────────────────────────────
    // CALLBACKS DE COLISÃO
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Chamado quando o jogador toca uma moeda.
     * Remove a moeda, incrementa pontuação, respawna se necessário.
     *
     * @param {Phaser.GameObjects.Rectangle} player
     * @param {Phaser.GameObjects.Rectangle} item
     */
    collectItem(player, item) {
        item.destroy();
        this.score += 10;
        this.scoreText.setText('DADOS COLETADOS: ' + this.score);

        if (this.items.getChildren().length === 0) {
            this.spawnItems();
        }
    }

    /**
     * Chamado quando o jogador toca um inimigo.
     * Reinicia a cena passando a classe para o init() — sem perder a seleção.
     *
     * @param {Phaser.GameObjects.Rectangle} player
     * @param {Phaser.GameObjects.Rectangle} enemy
     */
    hitEnemy(player, enemy) {
        // Passa a classe para que init() a recupere ao reiniciar
        this.scene.restart({ classe: this.classe });
    }
}