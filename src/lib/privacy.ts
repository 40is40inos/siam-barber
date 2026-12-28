import { shop, type Lang } from "./config";

/**
 * Bookings older than this lose name, phone and note (see eraseOldPersonalData).
 * The notice below states it, so change both together, and update the notice whenever we store something new.
 */
export const KEEP_YEARS = 2;

type Notice = {
  title: string;
  updated: string;
  sections: { title: string; text?: string; list?: string[] }[];
  contactTitle: string;
  contact: string;
};

export const privacy: Record<Lang, Notice> = {
  el: {
    title: "Απόρρητο",
    updated: "Τελευταία ενημέρωση: 28 Δεκεμβρίου 2026",
    sections: [
      {
        title: "Ποιος είναι υπεύθυνος",
        text: `Υπεύθυνος για τα στοιχεία σου είναι το κουρείο ${shop.name} (${shop.barber.el}).`,
      },
      {
        title: "Τι κρατάμε",
        list: [
          "Όνομα, τηλέφωνο και τη σημείωση, αν γράψεις.",
          "Το ραντεβού σου: μέρα, ώρα, υπηρεσία, τιμή, πότε το έκλεισες, αν ακυρώθηκε και αν δεν ήρθες.",
          "Γλώσσα, είδος συσκευής (κινητό, tablet ή υπολογιστής) και σύστημα (π.χ. Android).",
          "Ποιο ημερολόγιο πάτησες, αν ζήτησες υπενθύμιση στο Telegram και πότε στάλθηκε κάθε υπενθύμιση.",
          "Αν επιλέξεις Telegram, τον αριθμό συνομιλίας σου με το bot, για να σου στέλνουμε μηνύματα.",
        ],
      },
      {
        title: "Γιατί",
        list: [
          "Για να κρατήσουμε το ραντεβού σου και να επικοινωνήσουμε μαζί σου γι' αυτό. Χωρίς όνομα και τηλέφωνο δεν γίνεται κράτηση από τη σελίδα.",
          "Για να σου στείλουμε υπενθύμιση: στο Telegram μόνο αν το ζητήσεις, ή με SMS αν το κουρείο το έχει ενεργό. Αν δεν θέλεις SMS, πες το μας.",
          "Για στατιστικά του κουρείου, π.χ. ποιες ώρες έχουν κίνηση και ποιοι πελάτες έρχονται τακτικά. Αυτό βασίζεται στο έννομο συμφέρον μας να οργανώνουμε το μαγαζί.",
        ],
      },
      {
        title: "Ποιος άλλος τα βλέπει",
        text: "Δεν πουλάμε τα στοιχεία σου και δεν τα χρησιμοποιούμε για διαφημίσεις. Τα επεξεργάζονται για εμάς μόνο οι υπηρεσίες που χρειάζονται για να λειτουργεί η σελίδα:",
        list: [
          "Cloudflare (φιλοξενία της σελίδας) και Turso (βάση δεδομένων).",
          "Telegram, μόνο αν ζητήσεις υπενθύμιση εκεί.",
          "web2sms.gr, μόνο αν σου στείλουμε SMS.",
          "Google, Apple ή Outlook, μόνο αν πατήσεις να προσθέσεις το ραντεβού στο ημερολόγιό σου.",
          "Κάποιες από αυτές τις εταιρείες έχουν έδρα εκτός Ευρωπαϊκής Ένωσης και μπορεί να επεξεργάζονται στοιχεία εκεί.",
        ],
      },
      {
        title: "Για πόσο καιρό",
        text: `${KEEP_YEARS} χρόνια μετά το ραντεβού σβήνουμε αυτόματα όνομα, τηλέφωνο, σημείωση και στοιχεία Telegram. Μένουν μόνο στοιχεία που δεν δείχνουν ποιος είσαι, όπως η μέρα και η υπηρεσία.`,
      },
      {
        title: "Στη συσκευή σου",
        text: "Δεν χρησιμοποιούμε cookies παρακολούθησης ή διαφημίσεων. Ο browser σου θυμάται τη γλώσσα, το όνομα, το τηλέφωνο και τα ραντεβού σου, για να μην τα ξαναγράφεις. Σβήνονται αν καθαρίσεις τα δεδομένα της σελίδας.",
      },
      {
        title: "Τα δικαιώματά σου",
        text: "Μπορείς να ζητήσεις να δεις, να διορθώσεις ή να σβήσεις τα στοιχεία σου, να τα πάρεις σε αρχείο, να περιοριστεί η χρήση τους ή να αντιταχθείς σε αυτήν. Μπορείς επίσης να κάνεις καταγγελία στην Αρχή Προστασίας Δεδομένων Προσωπικού Χαρακτήρα (www.dpa.gr).",
      },
    ],
    contactTitle: "Επικοινωνία",
    contact: "Έλα από το κουρείο ή κάλεσέ μας στο",
  },
  en: {
    title: "Privacy",
    updated: "Last updated: 28 December 2026",
    sections: [
      {
        title: "Who is responsible",
        text: `The ${shop.name} barbershop (${shop.barber.en}) is responsible for your data.`,
      },
      {
        title: "What we keep",
        list: [
          "Your name, phone number and note, if you write one.",
          "Your appointment: day, time, service, price, when you booked, whether it was cancelled and whether you didn't come.",
          "Language, type of device (phone, tablet or computer) and system (e.g. Android).",
          "Which calendar you tapped, whether you asked for a Telegram reminder and when each reminder was sent.",
          "If you choose Telegram, your chat number with the bot, so we can message you.",
        ],
      },
      {
        title: "Why",
        list: [
          "To keep your appointment and contact you about it. Without a name and phone number you can't book on this site.",
          "To remind you: on Telegram only if you ask, or by SMS if the shop has it switched on. If you don't want SMS, tell us.",
          "For the shop's statistics, e.g. which hours are busy and which customers come regularly. This relies on our legitimate interest in running the shop well.",
        ],
      },
      {
        title: "Who else sees it",
        text: "We don't sell your data or use it for advertising. Only the services needed to run this site process it for us:",
        list: [
          "Cloudflare (hosting) and Turso (database).",
          "Telegram, only if you ask for a reminder there.",
          "web2sms.gr, only if we send you an SMS.",
          "Google, Apple or Outlook, only if you tap to add the appointment to your calendar.",
          "Some of these companies are based outside the European Union and may process data there.",
        ],
      },
      {
        title: "For how long",
        text: `${KEEP_YEARS} years after the appointment we automatically erase your name, phone number, note and Telegram details. Only details that don't show who you are remain, such as the day and service.`,
      },
      {
        title: "On your device",
        text: "We don't use tracking or advertising cookies. Your browser remembers your language, name, phone number and appointments, so you don't retype them. Clearing this site's data removes them.",
      },
      {
        title: "Your rights",
        text: "You can ask to see, correct or erase your data, get a copy as a file, limit its use or object to it. You can also complain to the Hellenic Data Protection Authority (www.dpa.gr).",
      },
    ],
    contactTitle: "Contact",
    contact: "Visit the shop or call us on",
  },
};
