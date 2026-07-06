// ============================================================
//  BOT DE TICKETS ANONYMES - PBHB
// ============================================================
// Objectif : une victime présumée de harcèlement/violence peut
// ouvrir un ticket en toute confiance. Elle doit se sentir (et
// être, de son point de vue) totalement anonyme : ni le staff qui
// traite le ticket au quotidien, ni personne d'autre, ne voit son
// pseudo Discord dans le salon de ticket.
//
// Fonctionnement :
// - Elle clique sur un bouton, remplit un petit formulaire.
// - Un salon de ticket est créé automatiquement, visible
//   uniquement par le rôle STAFF (pas par elle).
// - Elle continue la conversation en message privé avec le bot.
//   Chaque MP est relayé dans le salon via un webhook nommé
//   "Signalement anonyme" -> son vrai pseudo n'apparaît jamais.
// - Le staff répond normalement dans le salon (visible entre eux,
//   ce n'est pas eux qu'on anonymise) ; le bot relaie la réponse
//   en MP à la personne sous le nom générique "L'équipe du club",
//   sans révéler quel membre du staff a répondu.
//
// Sécurité / cas graves :
// - Dès l'ouverture du ticket, le bot poste AUTOMATIQUEMENT un
//   message indiquant qui a ouvert ce ticket dans un salon séparé
//   et restreint (IDENTITY_LOG_CHANNEL_ID), que tu configures pour
//   n'être visible que par les personnes de confiance (toi, le
//   co-président...). Le staff qui gère les tickets au jour le
//   jour n'a pas accès à ce salon.
// - Une note interne (jamais transmise à la personne) peut être
//   laissée par le staff dans le salon de ticket en préfixant le
//   message par "!".
// ============================================================

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  PermissionsBitField,
  ChannelType,
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID;
const TICKET_CATEGORY_ID = process.env.TICKET_CATEGORY_ID || null;
const IDENTITY_LOG_CHANNEL_ID = process.env.IDENTITY_LOG_CHANNEL_ID || null;

const DATA_FILE = path.join(__dirname, 'data', 'tickets.json');

// --- Petite "base de données" en fichier JSON (pas besoin de vraie DB) ---
function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    return { byChannel: {}, byUser: {} };
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}
function saveData(data) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel, Partials.Message], // nécessaire pour recevoir les MP
});

// Récupère le webhook du salon de ticket (ou le crée s'il n'existe pas encore)
async function getTicketWebhook(channel) {
  const webhooks = await channel.fetchWebhooks();
  let webhook = webhooks.find((w) => w.owner?.id === client.user.id);
  if (!webhook) {
    webhook = await channel.createWebhook({ name: 'Ticket Bot' });
  }
  return webhook;
}

// ------------------------------------------------------------
// Quand le bot est prêt : on enregistre les commandes
// ------------------------------------------------------------
client.once('ready', async () => {
  console.log(`✅ Connecté en tant que ${client.user.tag}`);

  const guild = await client.guilds.fetch(GUILD_ID);
  await guild.commands.set([
    {
      name: 'panel',
      description: "Poste le panneau pour ouvrir un ticket anonyme dans ce salon",
      default_member_permissions: PermissionsBitField.Flags.ManageGuild.toString(),
    },
  ]);
});

// ------------------------------------------------------------
// Gestion des interactions (commande, bouton, formulaire)
// ------------------------------------------------------------
client.on('interactionCreate', async (interaction) => {
  try {
    // --- Commande /panel ---
    if (interaction.isChatInputCommand() && interaction.commandName === 'panel') {
      const embed = new EmbedBuilder()
        .setTitle('🎫 Besoin de contacter le club en toute confidentialité ?')
        .setDescription(
          "Si tu subis du harcèlement, des violences, ou toute autre situation difficile, tu peux en parler " +
          "au club en toute confiance.\n\n" +
          "Clique sur le bouton ci-dessous pour ouvrir un ticket **anonyme**. Ton pseudo Discord ne sera **jamais " +
          "affiché** au staff qui te répondra.\n\n" +
          "*Après l'ouverture, continue la conversation directement en message privé avec le bot — tes messages " +
          "resteront anonymes.*"
        )
        .setColor(0x2b2d31);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('open_ticket')
          .setLabel('Ouvrir un ticket anonyme')
          .setEmoji('🎫')
          .setStyle(ButtonStyle.Primary)
      );

      await interaction.channel.send({ embeds: [embed], components: [row] });
      await interaction.reply({ content: '✅ Panneau publié.', ephemeral: true });
      return;
    }

    // --- Clic sur le bouton "Ouvrir un ticket anonyme" ---
    if (interaction.isButton() && interaction.customId === 'open_ticket') {
      const data = loadData();
      const existingChannelId = data.byUser[interaction.user.id];

      if (existingChannelId) {
        await interaction.reply({
          content: 'Tu as déjà un ticket ouvert. Continue simplement à écrire en message privé au bot.',
          ephemeral: true,
        });
        return;
      }

      const modal = new ModalBuilder()
        .setCustomId('ticket_modal')
        .setTitle('Ouvrir un ticket anonyme');

      const subjectInput = new TextInputBuilder()
        .setCustomId('subject')
        .setLabel('Sujet (court)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(100);

      const messageInput = new TextInputBuilder()
        .setCustomId('message')
        .setLabel('Ton message')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1500);

      modal.addComponents(
        new ActionRowBuilder().addComponents(subjectInput),
        new ActionRowBuilder().addComponents(messageInput)
      );

      await interaction.showModal(modal);
      return;
    }

    // --- Envoi du formulaire ---
    if (interaction.isModalSubmit() && interaction.customId === 'ticket_modal') {
      await interaction.deferReply({ ephemeral: true });

      const subject = interaction.fields.getTextInputValue('subject');
      const message = interaction.fields.getTextInputValue('message');

      const guild = interaction.guild;
      const staffRole = await guild.roles.fetch(STAFF_ROLE_ID);

      // Création du salon privé : STAFF UNIQUEMENT.
      // La personne n'y a pas accès, elle échange via MP avec le bot -> son
      // vrai pseudo n'apparaît jamais ici.
      const channel = await guild.channels.create({
        name: `ticket-anonyme-${Math.floor(1000 + Math.random() * 9000)}`,
        type: ChannelType.GuildText,
        parent: TICKET_CATEGORY_ID || undefined,
        permissionOverwrites: [
          {
            id: guild.roles.everyone.id,
            deny: [PermissionsBitField.Flags.ViewChannel],
          },
          {
            id: staffRole.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
            ],
          },
          {
            id: client.user.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ManageChannels,
              PermissionsBitField.Flags.ManageWebhooks,
            ],
          },
        ],
      });

      // Sauvegarde du lien salon <-> utilisateur (jamais affiché dans le
      // salon de ticket lui-même)
      const data = loadData();
      data.byChannel[channel.id] = interaction.user.id;
      data.byUser[interaction.user.id] = channel.id;
      saveData(data);

      // Message d'intro pour le staff (bouton fermer)
      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('close_ticket')
          .setLabel('Fermer le ticket')
          .setEmoji('🔒')
          .setStyle(ButtonStyle.Danger)
      );
      await channel.send({
        content:
          `📩 **Nouveau ticket anonyme** — ${staffRole}\n` +
          `Répondez normalement ici, la personne recevra votre réponse en MP sans savoir qui a répondu.\n` +
          `Pour une note interne non transmise à la personne, préfixez votre message par "!".`,
        components: [closeRow],
      });

      // Envoi du message initial via webhook, sous le nom "Signalement anonyme"
      const webhook = await getTicketWebhook(channel);
      await webhook.send({
        username: 'Signalement anonyme',
        content: `**Sujet : ${subject}**\n\n${message}`,
      });

      // --- Journalisation automatique de l'identité dans un salon séparé et restreint ---
      // Le staff qui gère les tickets au quotidien NE VOIT PAS ce salon.
      // Seules les personnes à qui tu donnes accès à IDENTITY_LOG_CHANNEL_ID
      // (ex : co-présidents) peuvent remonter jusqu'à l'identité réelle,
      // en cas de situation grave (harcèlement, violence, menace...).
      if (IDENTITY_LOG_CHANNEL_ID) {
        try {
          const identityChannel = await client.channels.fetch(IDENTITY_LOG_CHANNEL_ID);
          const identityEmbed = new EmbedBuilder()
            .setTitle('🆔 Nouveau ticket anonyme ouvert')
            .setDescription(
              `**Salon du ticket :** ${channel} (\`${channel.id}\`)\n` +
              `**Ouvert par :** <@${interaction.user.id}> — ${interaction.user.tag} (\`${interaction.user.id}\`)\n\n` +
              `⚠️ À consulter uniquement en cas de situation grave nécessitant d'identifier la personne.`
            )
            .setColor(0xed4245)
            .setTimestamp();
          await identityChannel.send({ embeds: [identityEmbed] });
        } catch (e) {
          console.error("Impossible de poster dans le salon d'identification :", e);
        }
      }

      await interaction.editReply({
        content: '✅ Ton ticket a bien été envoyé de manière anonyme. Le staff va te répondre par MP. Continue simplement à écrire ici, en message privé au bot, pour poursuivre la conversation.',
      });
      return;
    }

    // --- Fermeture du ticket ---
    if (interaction.isButton() && interaction.customId === 'close_ticket') {
      const data = loadData();
      const userId = data.byChannel[interaction.channel.id];

      if (userId) {
        try {
          const user = await client.users.fetch(userId);
          await user.send('🔒 Ton ticket a été fermé par le staff. Merci de nous avoir contactés.');
        } catch (e) {
          // MP fermés côté utilisateur, on ignore
        }
        delete data.byChannel[interaction.channel.id];
        delete data.byUser[userId];
        saveData(data);
      }

      await interaction.reply('🔒 Fermeture du salon dans 5 secondes...');
      setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
      return;
    }
  } catch (err) {
    console.error('Erreur interaction :', err);
    if (interaction.isRepliable()) {
      interaction
        .reply({ content: "❌ Une erreur est survenue, réessaie ou préviens un admin.", ephemeral: true })
        .catch(() => {});
    }
  }
});

// ------------------------------------------------------------
// Relais des messages (aucune suppression nécessaire, l'anonymat
// est garanti par construction : la personne n'a jamais accès au
// salon, elle passe toujours par le MP du bot)
// ------------------------------------------------------------
client.on('messageCreate', async (message) => {
  if (message.author.bot) return; // on ignore les messages du bot / webhook

  const data = loadData();

  // --- Cas 1 : message envoyé en MP au bot -> relayer dans le salon de ticket ---
  if (message.channel.type === ChannelType.DM) {
    const channelId = data.byUser[message.author.id];
    if (!channelId) {
      await message.reply(
        "Tu n'as pas de ticket ouvert. Va sur le serveur du club et clique sur « Ouvrir un ticket anonyme »."
      );
      return;
    }
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const channel = await guild.channels.fetch(channelId);
      const webhook = await getTicketWebhook(channel);
      await webhook.send({
        username: 'Signalement anonyme',
        content: message.content || '[pièce jointe / message vide]',
        files: [...message.attachments.values()],
      });
      await message.react('✅');
    } catch (e) {
      console.error('Erreur relais MP -> salon :', e);
      await message.reply("❌ Impossible de transmettre ton message, le ticket a peut-être été fermé.");
    }
    return;
  }

  // --- Cas 2 : message envoyé par le staff dans un salon de ticket -> relayer en MP ---
  if (data.byChannel[message.channel.id]) {
    // Note interne : préfixée par "!", jamais envoyée à la personne
    if (message.content.startsWith('!')) {
      await message.react('📝');
      return;
    }

    const userId = data.byChannel[message.channel.id];
    try {
      const user = await client.users.fetch(userId);
      const embed = new EmbedBuilder()
        .setAuthor({ name: "📩 Réponse de l'équipe du club" })
        .setDescription(message.content || '[pièce jointe]')
        .setColor(0x2b2d31);
      await user.send({ embeds: [embed], files: [...message.attachments.values()] });
      await message.react('📤');
    } catch (e) {
      await message.reply("⚠️ Impossible d'envoyer le MP (la personne a peut-être bloqué ses MP).");
    }
    return;
  }
});

client.login(TOKEN);
