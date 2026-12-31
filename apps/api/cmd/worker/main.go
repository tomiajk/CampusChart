// Command worker starts the CampusCharts worker process.
package main

import (
	"os"

	"campuscharts/api/internal/app"
	"campuscharts/api/internal/config"
)

func main() {
	os.Exit(app.Run(config.Worker))
}
