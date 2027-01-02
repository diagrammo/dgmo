### Security

- Org chart imports now stop expanding after 1,000 file reads or 100,000 emitted lines in one resolution, with a diagnostic that names the limit reached and the import where it stopped. Before this, ten tiny files that each imported the next four times made about 350,000 reads and could exhaust the process's memory. The depth limit (10) and the cycle check are unchanged. (diagrammo/diagrammo#3665)
