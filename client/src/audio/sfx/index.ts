import { playCapture } from './capture.js';
import { playCaptureLand } from './captureLand.js';
import { playCaptureStep } from './captureStep.js';
import { playChatMessage } from './chatMessage.js';
import { playClick } from './click.js';
import { playDiceRoll } from './diceRoll.js';
import { playForfeit } from './forfeit.js';
import { playHome } from './home.js';
import { playNoMoves } from './noMoves.js';
import { playSafe } from './safe.js';
import { playSix } from './six.js';
import { playStep } from './step.js';
import { playWin } from './win.js';

export const soundFx = {
  click: playClick,
  diceRoll: playDiceRoll,
  step: playStep,
  six: playSix,
  capture: playCapture,
  captureStep: playCaptureStep,
  captureLand: playCaptureLand,
  safe: playSafe,
  home: playHome,
  forfeit: playForfeit,
  noMoves: playNoMoves,
  chatMessage: playChatMessage,
  win: playWin,
};
