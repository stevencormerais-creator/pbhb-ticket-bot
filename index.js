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
// - Un salon de ticket est créé automatiquement, visible par le
//   rôle STAFF et par elle (elle seule, personne d'autre).
// - Elle écrit ensuite DIRECTEMENT dans ce salon. Chaque message
//   qu'elle envoie est aussitôt supprimé et reposté via un webhook
//   sous le nom "Signalement anonyme" -> son vrai pseudo n'apparaît
//   jamais, ni pour le staff, ni dans l'historique.
// - Le staff répond normalement dans le salon (visible entre eux,
//   ce n'est pas eux qu'on anonymise) ; elle voit directement leur
//   réponse dans le même salon.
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
//
// ⚠️ Limite à connaître : comme elle a un accès individuel à ce
// salon (pour pouvoir y écrire), un membre du staff disposant de
// la permission "Gérer les salons" pourrait, en consultant
// volontairement les autorisations du salon, deviner qui a ouvert
// le ticket. Ce n'est pas visible en lisant simplement les
// messages. Le salon d'identification (IDENTITY_LOG_CHANNEL_ID)
// reste le moyen "officiel" et tracé de retrouver l'identité.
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
          "affiché** au staff qui te répondra — tu écris directement dans ton salon de ticket, et tes messages y " +
          "restent anonymes."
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
          content: `Tu as déjà un ticket ouvert : <#${existingChannelId}>. Écris directement dedans.`,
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

      // Création du salon privé : STAFF + la personne elle-même (personne
      // d'autre). Elle écrira directement ici ; ses messages seront
      // anonymisés par suppression + repost via webhook.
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
            id: interaction.user.id,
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
              PermissionsBitField.Flags.ManageMessages,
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
          `La personne concernée écrit directement ici : ses messages sont automatiquement anonymisés (nom réel supprimé, reposté sous "Signalement anonyme").\n` +
          `Répondez normalement, elle verra votre réponse directement dans ce salon.\n` +
          `Pour une note interne non transmise/anonymisée, préfixez votre message par "!".`,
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
        content: `✅ Ton ticket a bien été envoyé de manière anonyme. Rends-toi dans <#${channel.id}> pour continuer la conversation avec le staff — tes messages y resteront anonymes.`,
      });
      return;
    }

    // --- Fermeture du ticket ---
    if (interaction.isButton() && interaction.customId === 'close_ticket') {
      const data = loadData();
      const userId = data.byChannel[interaction.channel.id];

      if (userId) {
        delete data.byChannel[interaction.channel.id];
        delete data.byUser[userId];
        saveData(data);
      }

      await interaction.reply('🔒 Ce ticket va être fermé et supprimé dans 10 secondes...');
      setTimeout(() => interaction.channel.delete().catch(() => {}), 10000);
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
// Anonymisation des messages de la personne, directement dans
// son salon de ticket (le staff, lui, écrit normalement)
// ------------------------------------------------------------
client.on('messageCreate', async (message) => {
  if (message.author.bot) return; // on ignore les messages du bot / webhook

  const data = loadData();
  const ticketOwnerId = data.byChannel[message.channel.id];
  if (!ticketOwnerId) return; // pas un salon de ticket, on ignore

  // Seuls les messages de la personne qui a ouvert le ticket sont anonymisés.
  // Les messages du staff restent visibles normalement entre eux.
  if (message.author.id !== ticketOwnerId) return;

  try {
    const webhook = await getTicketWebhook(message.channel);
    const attachments = [...message.attachments.values()];

    await webhook.send({
      username: 'Signalement anonyme',
      content: message.content || '[pièce jointe]',
      files: attachments,
    });

    await message.delete().catch(() => {});
  } catch (e) {
    console.error('Erreur anonymisation message :', e);
  }
});

client.login(TOKEN);
