import ControlButton from "@/components/Admin/ControlButton";
import { debounce, isFinalRoundPointsGiven } from "@/lib/utils";
import { FinalRound, Game, WSEvent } from "@/src/types/game";
import { Award, Check, Eye, EyeOff, Repeat } from "lucide-react";
import { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";

interface FinalRoundButtonControlsProps {
  game: Game;
  send: (data: WSEvent) => void;
  setGame: Dispatch<SetStateAction<Game | null>>;
}

const TEXT_SHADOW = "2px 2px 0 black";

/** Selection is stored negative (-(n + 1)) until points are awarded. */
function pickedAnswer(row: FinalRound) {
  return row.selection >= 0 ? row.selection : -row.selection - 1;
}

function isAwarded(row: FinalRound) {
  return row.revealed && row.selection >= 0;
}

function updateActiveRow(game: Game, index: number, change: (row: FinalRound) => FinalRound): Game {
  const key = game.is_final_second ? "final_round_2" : "final_round";
  return { ...game, [key]: game[key].map((row, i) => (i === index ? change(row) : row)) };
}

/** A read-only copy of one row as the TV shows it. */
function TvRow({ row, hiddenOnTv }: { row: FinalRound; hiddenOnTv: boolean }) {
  const { t } = useTranslation();
  const showAnswer = row.revealed && row.input;
  return (
    <div className="flex h-9 flex-row gap-1.5 uppercase">
      <div
        className={`flex min-w-0 grow items-center border-2 bg-black px-2 text-white ${hiddenOnTv ? "opacity-50" : ""}`}
      >
        {showAnswer && (
          <span className="truncate text-xl font-bold" style={{ textShadow: TEXT_SHADOW }}>
            {row.input}
          </span>
        )}
      </div>
      <div
        className={`flex w-12 shrink-0 items-center justify-center border-2 bg-black text-xl font-bold text-white ${hiddenOnTv ? "opacity-50" : ""}`}
      >
        {isAwarded(row) ? t("number", { count: row.points }) : ""}
      </div>
    </div>
  );
}

interface ControlRowProps extends FinalRoundButtonControlsProps {
  row: FinalRound;
  index: number;
}

function ControlRow({ game, send, setGame, row, index }: ControlRowProps) {
  const { t } = useTranslation();
  const partner = game.is_final_second ? game.final_round[index] : null;
  const awarded = isAwarded(row);
  // Once this player's points were given to their team, their score must not change.
  const locked = game.settings.final_round_teams && isFinalRoundPointsGiven(game, game.is_final_second ? 1 : 0);

  function commit(next: Game) {
    setGame(next);
    send({ action: "data", data: next });
  }

  return (
    <div
      className={`flex flex-col gap-0.5 rounded-xl border-2 px-2 py-0.5 ${
        awarded ? "border-success-500 bg-blue-950" : "border-blue-700 bg-blue-950"
      }`}
    >
      <div className="flex flex-row flex-wrap items-center gap-x-3 font-sans text-sm leading-tight text-white [@media(min-height:850px)]:text-base">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white font-bold text-blue-900">
          {t("number", { count: index + 1 })}
        </span>
        <span className="grow font-semibold">{row.question}</span>
        {partner && (
          <span className="ml-auto flex flex-row items-center gap-2">
            <span className="flex flex-row gap-1 text-xs opacity-80 [@media(min-height:850px)]:text-base">
              {game.settings.final_round_teams ? t("Other Team's Answer") : t("Partner's Answer")}:
              <b className="max-w-72 truncate uppercase" title={partner.input}>
                {partner.input || `(${t("No Answer")})`}
              </b>
            </span>
            {partner.input && (
              <button
                id={`alreadyAnswered${index}Button`}
                type="button"
                title={t("Play the duplicate answer sound")}
                className="inline-flex items-center gap-1 rounded-lg border-2 border-warning-900 bg-warning-500 px-2 py-px text-xs font-bold leading-none text-black hover:bg-warning-700"
                onClick={() => send({ action: "duplicate" })}
              >
                <Repeat size={12} />
                {t("Already Answered")}
              </button>
            )}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1.5 xl:min-h-[clamp(2rem,5vh,3.25rem)] xl:flex-row">
        {/* WHAT THE TV SHOWS FOR THIS ROW */}
        <div className="flex min-w-0 flex-row gap-1.5 xl:flex-[2]">
          <div
            className={`relative flex min-w-0 grow items-center border-2 bg-black ${
              row.revealed ? "border-white" : "border-dashed border-blue-300"
            }`}
          >
            <input
              id={`finalRoundAnswer${index}Input`}
              aria-label={t("What did the player say?")}
              className="w-full min-w-0 bg-transparent px-2 text-xl font-bold uppercase text-white outline-none placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:normal-case placeholder:text-blue-300"
              style={{ textShadow: TEXT_SHADOW }}
              placeholder={t("Type what the player said")}
              defaultValue={row.input}
              onChange={debounce((e: React.ChangeEvent<HTMLInputElement>) => {
                const input = e.target.value;
                setGame((prevGame) => {
                  if (prevGame === null) return prevGame;
                  const next = updateActiveRow(prevGame, index, (r) => ({ ...r, input }));
                  send({ action: "data", data: next });
                  return next;
                });
              })}
            />
            <span
              className="pointer-events-none absolute right-2 flex shrink-0 flex-row items-center gap-1 rounded bg-blue-900 px-1.5 py-0.5 font-sans text-xs text-white"
              title={row.revealed ? t("Showing on TV") : t("Hidden on TV")}
            >
              {row.revealed ? <Eye size={12} /> : <EyeOff size={12} />}
            </span>
          </div>
          <div
            className={`flex w-12 shrink-0 items-center justify-center border-2 bg-black text-xl font-bold text-white ${
              awarded ? "border-white" : "border-dashed border-blue-300"
            }`}
            style={{ textShadow: TEXT_SHADOW }}
            aria-label={t("Points")}
          >
            {awarded ? t("number", { count: row.points }) : ""}
          </div>
        </div>

        {/* CONTROLS IN THE ORDER THEY ARE USED */}
        <div className="grid min-w-0 gap-1.5 font-sans sm:grid-cols-[auto_minmax(0,1fr)_auto] xl:flex-[3]">
          <button
            id={`finalRoundAnswer${index}RevealButton`}
            type="button"
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-1 text-sm font-semibold ${
              row.revealed
                ? "border-blue-300 bg-blue-900 text-white hover:bg-blue-800"
                : "border-white bg-primary-700 text-white hover:bg-primary-900"
            }`}
            onClick={() => {
              // Old saved games stored a non-negative selection before points were awarded.
              const next = updateActiveRow(game, index, (r) =>
                r.points === 0 && r.selection >= 0
                  ? { ...r, revealed: true, selection: -(r.selection + 1) }
                  : { ...r, revealed: true }
              );
              commit(next);
              send({ action: "final_reveal" });
            }}
          >
            {row.revealed ? <Check size={16} /> : <Eye size={16} />}
            {row.revealed ? t("Revealed") : t("Reveal Answer")}
          </button>
          <select
            id={`finalRoundAnswer${index}Selector`}
            aria-label={t("Matching answer")}
            value={pickedAnswer(row)}
            disabled={locked}
            className="min-w-0 rounded-lg border-2 border-blue-300 bg-black px-1 py-1 text-sm text-white disabled:opacity-50"
            onChange={(e) => {
              const picked = parseInt(e.target.value);
              commit(updateActiveRow(game, index, (r) => ({ ...r, selection: -(picked + 1) })));
            }}
          >
            <option value={0}>({t("No Answer")}) 0</option>
            {row.answers.map((answer, answerIndex) => (
              <option key={`answers-${answerIndex}`} value={answerIndex + 1}>
                {answer[0]} {answer[1]}
              </option>
            ))}
          </select>
          <button
            id={`finalRoundAnswers${index}SubmitButton`}
            type="button"
            disabled={locked}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border-2 border-success-900 bg-success-700 px-2 py-1 text-sm font-semibold text-white hover:bg-success-900 disabled:pointer-events-none disabled:opacity-50"
            onClick={() => {
              const picked = pickedAnswer(row);
              const answer = picked !== 0 ? row.answers[picked - 1] : null;
              const points = answer ? Number(answer[1]) || 0 : 0;
              commit(updateActiveRow(game, index, (r) => ({ ...r, points, selection: picked })));
              send({ action: picked !== 0 ? "final_submit" : "mistake" });
            }}
          >
            <Award size={16} />
            {t("Award points")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function FinalRoundButtonControls({ game, send, setGame }: FinalRoundButtonControlsProps) {
  const { t } = useTranslation();
  const activeColumn = game.is_final_second ? 1 : 0;
  const columns = [game.final_round ?? [], game.final_round_2 ?? []];

  function columnLabel(column: number) {
    if (column === activeColumn) return t("Playing now");
    if (column === 0) return game.hide_first_round ? t("Hidden on TV") : t("Showing on TV");
    return t("Up next");
  }

  return (
    <div className="font-oswald rounded-2xl bg-blue-900 p-2 shadow-inner">
      <div
        className={`grid gap-2 ${
          activeColumn === 0
            ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,1fr)]"
            : "lg:grid-cols-[minmax(0,1fr)_minmax(0,5fr)]"
        }`}
      >
        {columns.map((rows, column) => (
          <div
            key={`final-column-${column}`}
            className={`flex min-w-0 flex-col gap-1 ${column === activeColumn ? "" : "order-last lg:order-none"}`}
          >
            <div
              className={`flex flex-row flex-wrap items-center justify-between gap-x-2 font-sans text-white ${
                column === activeColumn ? "[@media(max-height:849px)]:hidden" : ""
              }`}
            >
              <span className="text-sm font-bold uppercase tracking-wider">
                {t("player")} {t("number", { count: column + 1 })}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  column === activeColumn ? "bg-warning-500 text-black" : "bg-blue-950 text-white"
                }`}
              >
                {columnLabel(column)}
              </span>
            </div>
            {rows.map((row, index) =>
              column === activeColumn ? (
                <ControlRow
                  key={`${game.is_final_second ? "final-round-2" : "final-round-1"}-row-${index}`}
                  game={game}
                  send={send}
                  setGame={setGame}
                  row={row}
                  index={index}
                />
              ) : (
                <TvRow
                  key={`final-tv-${column}-${index}`}
                  row={row}
                  hiddenOnTv={column === 0 && game.hide_first_round}
                />
              )
            )}
            {column === 0 && column !== activeColumn && (
              <ControlButton
                id={game.hide_first_round ? "revealFirstRoundFinalButton" : "hideFirstRoundAnswersButton"}
                variant={game.hide_first_round ? "primary" : "neutral"}
                size="sm"
                className="mt-1 font-sans"
                icon={game.hide_first_round ? <Eye size={18} /> : <EyeOff size={18} />}
                onClick={() => {
                  const next = { ...game, hide_first_round: !game.hide_first_round };
                  setGame(next);
                  send({ action: "data", data: next });
                }}
              >
                {game.hide_first_round ? t("Reveal First Round Answers") : t("Hide First Round Answers")}
              </ControlButton>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
