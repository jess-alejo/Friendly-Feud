import ScaleToFit from "@/components/ScaleToFit";
import RoomCode from "@/components/Title/RoomCode";
import Team from "@/components/Title/Team";
import TitleLogo from "@/components/TitleLogo";
import { avatarsEnabled } from "@/lib/avatars";
import { Game, RegisteredPlayer } from "@/types/game";
import Image from "next/image";

interface TitlePageProps {
  game: Game;
}

export default function TitlePage({ game }: TitlePageProps) {
  function returnTeamMates(team: number) {
    return Object.values(game.registeredPlayers).filter((player: RegisteredPlayer) => player.team === team);
  }

  const showAvatars = avatarsEnabled(game);

  return (
    <div className="title-page-background h-screen w-full bg-gradient-to-t from-primary-900 via-primary-200 to-primary-900 p-[2vw]">
      <ScaleToFit contain className="flex h-full w-full items-center justify-center">
        <div className="flex flex-col items-center gap-6">
          {game.settings.logo_url ? (
            <div className="relative h-[480px] w-[1100px]">
              <Image
                fill
                style={{ objectFit: "contain" }}
                src={`${game.settings.logo_url}?v=${Date.now()}`}
                alt="Game logo"
                priority
                unoptimized
              />
            </div>
          ) : (
            <div className="w-[1100px]">
              <TitleLogo insert={game.title_text} />
            </div>
          )}

          {!game.settings.hide_join_info && (
            <div className="grid min-h-[200px] w-[1300px] grid-cols-3 gap-4">
              <Team team={game.teams[0].name} players={returnTeamMates(0)} showAvatars={showAvatars} />
              <RoomCode code={game.room} />
              <Team team={game.teams[1].name} players={returnTeamMates(1)} showAvatars={showAvatars} />
            </div>
          )}
        </div>
      </ScaleToFit>
    </div>
  );
}
