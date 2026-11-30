import { useState } from "react";
import { Check, FlaskConical, Link2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PATCH_ID = "grade-forecast-tracking";
const getPatchStorageKey = (userId) => `notesgym_patch_${PATCH_ID}_${userId}`;

const copy = {
  fr: {
    title: "Nouveautés NotesGym",
    subtitle: "Prévois une note et mesure l’écart avec ton résultat.",
    button: "Compris",
    dismiss: "Ne plus afficher",
    items: [
      ["Avant l’épreuve", "Tout en haut d’Insights, ouvre « Prévoir une note ». Choisis la matière, le nom et la date de l’évaluation. Enregistre la prévision au plus tard la veille de l’épreuve pour la figer."],
      ["Quand tu reçois ta note", "Dans « Ajouter une note », sélectionne l’évaluation dans « Relier à une prévision », puis saisis la note réelle. Tu peux relier la prévision à partir de la date prévue de l’épreuve."],
      ["Suis la précision dans le Lab", "Ouvre « Prévisions enregistrées » pour voir les écarts. Relie tes résultats au fil de l’année pour que NotesGym puisse mesurer si ses corrections améliorent les prochaines prévisions."],
    ],
  },
  en: {
    title: "What's new in NotesGym",
    subtitle: "Forecast a grade and see how close it was to the result.",
    button: "Got it",
    dismiss: "Don’t show again",
    items: [
      ["Before the assessment", "Find “Forecast a grade” at the top of Insights. Choose the subject, assessment name and date, then save the forecast by the day before the assessment to lock it in."],
      ["When you receive your grade", "In “Add grade”, select the assessment under “Link to a forecast”, then enter your actual grade. You can link it starting on the scheduled assessment date."],
      ["Track accuracy in the Lab", "Open “Saved forecasts” to see the errors. Link your grades throughout the year so NotesGym can measure whether its corrections improve future forecasts."],
    ],
  },
  de: {
    title: "Neu in NotesGym",
    subtitle: "Prognostiziere eine Note und vergleiche sie mit dem Ergebnis.",
    button: "Verstanden",
    dismiss: "Nicht mehr anzeigen",
    items: [
      ["Vor der Prüfung", "«Note prognostizieren» findest du ganz oben in Insights. Wähle Fach, Name und Datum der Prüfung und speichere die Prognose spätestens am Vortag, um sie festzuhalten."],
      ["Wenn du deine Note erhältst", "Wähle unter «Note hinzufügen» bei «Mit einer Prognose verknüpfen» die Prüfung aus und gib die tatsächliche Note ein. Die Verknüpfung ist ab dem geplanten Prüfungstag möglich."],
      ["Genauigkeit im Lab verfolgen", "Unter «Gespeicherte Prognosen» siehst du die Abweichungen. Verknüpfe deine Ergebnisse im Laufe des Schuljahrs, damit NotesGym messen kann, ob die Korrekturen künftige Prognosen verbessern."],
    ],
  },
};

const icons = [Sparkles, Link2, FlaskConical];

export default function PatchNotesPopup({ userId }) {
  const storageKey = getPatchStorageKey(userId);
  const [isOpen, setIsOpen] = useState(() => localStorage.getItem(storageKey) !== "1");
  const [dismissed, setDismissed] = useState(false);
  const language = localStorage.getItem("notesgym_language") || "fr";
  const t = copy[language] || copy.fr;

  const updateDismissal = (checked) => {
    setDismissed(checked);
    if (checked) localStorage.setItem(storageKey, "1");
    else localStorage.removeItem(storageKey);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="!z-[80] max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto border-0 bg-[#e0e5eb] p-0 text-slate-600 shadow-[18px_18px_40px_#aeb4bc,-18px_-18px_40px_#ffffff] sm:rounded-3xl">
        <div className="rounded-t-3xl bg-gradient-to-br from-slate-600 to-slate-800 px-6 py-7 text-white sm:px-8">
          <DialogHeader>
            <DialogTitle className="text-2xl text-white sm:text-3xl">{t.title}</DialogTitle>
            <DialogDescription className="text-slate-300">{t.subtitle}</DialogDescription>
          </DialogHeader>
        </div>
        <div className="space-y-4 px-6 py-7 sm:px-8">
          {t.items.map(([title, description], index) => {
            const Icon = icons[index];
            return (
              <section className="flex gap-4" key={title}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-[4px_4px_8px_#b8bdc4,-4px_-4px_8px_#ffffff]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-bold text-slate-700">{title}</h3>
                  <p className="text-sm leading-relaxed">{description}</p>
                </div>
              </section>
            );
          })}
          <DialogFooter className="flex-col gap-2 sm:items-center sm:justify-between sm:space-x-0">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={dismissed} onChange={event => updateDismissal(event.target.checked)}
                className="h-5 w-5 accent-slate-700" />
              {t.dismiss}
            </label>
            <button type="button" onClick={() => setIsOpen(false)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-700 px-6 py-3 font-semibold text-white hover:bg-slate-800 focus-visible:ring-2 sm:w-auto">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t.button}
            </button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
