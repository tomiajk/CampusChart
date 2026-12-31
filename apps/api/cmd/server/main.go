// Command server starts the CampusCharts server process.
package main

import (
	"os"

	"campuscharts/api/internal/app"
	"campuscharts/api/internal/config"
)

func main() {
	os.Exit(app.Run(config.Server))
}
