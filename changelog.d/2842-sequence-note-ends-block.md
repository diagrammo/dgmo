### Fixed

- Sequence: a note written as the last line of a block (`loop`, `if`, …) is drawn inside its frame. The frame, and every frame around it, now grows to hold the note; before, the note hung below the frames and read as outside them. A call after the block moves down to clear the note and the frames, and the next `else` branch starts below a note that ends the branch before it.
