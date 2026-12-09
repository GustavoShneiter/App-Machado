# Machado Profissional 1.3.11

- [Web / iPhone](https://profissionais-machado.45-140-203-243.sslip.io/profissional).
- [Android 1.3.11](https://raw.githubusercontent.com/GustavoShneiter/App-Machado/main/releases/android/Machado-Profissional-v1.3.11.apk). Novos APKs assinados, verificados localmente no Defender sem ameaças detectadas. As versões anteriores Gestão 1.21.0 e Profissional 1.3.0 continuam suspensas..
- [Instalar no iPhone](https://profissionais-machado.45-140-203-243.sslip.io/profissional/instalar).
- [Central de acessos](../../docs/CENTRAL-DE-ACESSOS.md).

Um único aplicativo e endereço para toda a equipe. Cada profissional entra com o e-mail e a senha definidos pela administração. O login determina a unidade, a própria agenda e as próprias comissões. Nenhum faturamento geral ou resultado alheio é retornado ao barbeiro.

**Minha Agenda:** agenda própria, novos agendamentos, encaixes, bloqueios pontuais e recorrentes. Grade de 06h a 23h em intervalos de 40 min, compacta e preservada. A API limita ações ao profissional conectado.

**Minhas comandas:** produtos e serviços do catálogo da Gestão, descontos, gorjetas, recebimento e exclusão das próprias comandas em aberto ou prontas. Produtos removidos voltam ao estoque.

**Meu Caixa:** saldo de comissões a receber, resultados do período, metas, evolução semanal e extrato agrupado por dia. Detalhes dos lançamentos, comparação de semanas e gráfico ficam em janelas. Só a administração define metas de comissão, serviços e clientes. O barbeiro acompanha e pode ocultar a visualização. Ocultar não apaga os valores. Os pagamentos das próprias comandas entram no Caixa da Gestão. O registro de repasses continua na administração.

**Menu:** foto, conta e senha, indicadores, visibilidade das metas e **Versão web**. Para recarregar dados, puxe para baixo a partir do topo. Duas atualizações no mesmo segundo também renovam Caixa e preferências. Animações de progresso respeitam a preferência por reduzir movimento.

No iPhone, abra o link no Safari e use **Compartilhar → Adicionar à Tela de Início**. É a edição web instalável, com a mesma interface do Android e login individual; exige internet. O pacote Android com.barbeariamachado.profissional, código 15, pode coexistir com o administrativo.

Fontes em src/professional/, API em server/professionals.mjs. Preferências são persistidas por perfil; metas são escritas somente por server/professional-goals.mjs com autorização administrativa. O banco é compartilhado entre edições e isolado por unidade.

Compilação: npm run build:professional ou npm run android:professional. O build usa dist-professional e restaura os recursos administrativos após empacotar. Assinatura e contas de teste ficam fora do Git. [Guia e verificações](../../docs/ENTREGA-1.19.10.md).
