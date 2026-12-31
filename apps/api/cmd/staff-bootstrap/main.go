// Command staff-bootstrap runs once per independently provisioned database.
package main

import (
	"context"
	"log"
	"os"
	"time"

	"campuscharts/api/internal/platform/database"
	"campuscharts/api/internal/staff"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	env := os.Getenv("CC_STAFF_ENVIRONMENT")
	if env == "" || env != os.Getenv("CC_BOOTSTRAP_CONFIRM") {
		log.Fatal("confirm the intended staff environment")
	}
	db, err := database.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal("database unavailable")
	}
	defer db.Close()
	if err = staff.Bootstrap(ctx, db, env, os.Getenv("CC_OWNER_ACCOUNT"), os.Getenv("CC_ADMIN_ACCOUNT")); err != nil {
		log.Fatal("staff bootstrap rejected, check deployment state and both authenticator proofs")
	}
	log.Print("staff bootstrap committed")
}
