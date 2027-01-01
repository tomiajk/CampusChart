-- Verified staging only. Keep operator edits and retired records intact.
-- registered_by identifies this import, never an interactive staff identity.
WITH directory(state, initials, name, alias) AS (VALUES
  ('Lagos','UNILAG','University of Lagos','Akoka'),
  ('Lagos','LASU','Lagos State University','Ojo'),
  ('Lagos','PAU','Pan-Atlantic University','Pan Atlantic University'),
  ('Ogun','CU','Covenant University','Ota'),
  ('Ogun','BU','Babcock University','Ilishan Remo'),
  ('Ogun','FUNAAB','Federal University of Agriculture Abeokuta','UNAAB'),
  ('Osun','OAU','Obafemi Awolowo University','Ile-Ife'),
  ('Osun','UNIOSUN','Osun State University','Osogbo'),
  ('Osun','BOWEN','Bowen University','Iwo'),
  ('Oyo','UI','University of Ibadan','Ibadan'),
  ('Ekiti','ABUAD','Afe Babalola University','Ado-Ekiti'),
  ('Ekiti','EKSU','Ekiti State University','Ado Ekiti'),
  ('Ekiti','FUOYE','Federal University Oye-Ekiti','Oye Ekiti'),
  ('Ondo','FUTA','Federal University of Technology Akure','Akure'),
  ('Ondo','AAUA','Adekunle Ajasin University','Akungba'),
  ('Rivers','RSU','Rivers State University','RSUST'),
  ('Rivers','UNIPORT','University of Port Harcourt','Port-Harcourt'),
  ('Edo','UNIBEN','University of Benin','Benin City'),
  ('Cross River','UNICAL','University of Calabar','Calabar'),
  ('Akwa Ibom','UNIUYO','University of Uyo','Uyo'),
  ('Delta','FUPRE','Federal University of Petroleum Resources Effurun','Effurun'),
  ('Bayelsa','FUOTUOKE','Federal University Otuoke','FUO'),
  ('Enugu','UNN','University of Nigeria Nsukka','University of Nigeria'),
  ('Anambra','UNIZIK','Nnamdi Azikiwe University','Awka'),
  ('Imo','FUTO','Federal University of Technology Owerri','Owerri'),
  ('Abia','MOUAU','Michael Okpara University of Agriculture Umudike','Umudike'),
  ('Ebonyi','AE-FUNAI','Alex Ekwueme Federal University Ndufu-Alike','FUNAI'),
  ('Kwara','KWASU','Kwara State University','Malete'),
  ('Kwara','UNILORIN','University of Ilorin','Ilorin'),
  ('Kogi','FUL','Federal University Lokoja','FULOKOJA'),
  ('Niger','FUTMINNA','Federal University of Technology Minna','FUT Minna'),
  ('Plateau','UNIJOS','University of Jos','Jos'),
  ('Benue','JOSTUM','Joseph Sarwuan Tarka University Makurdi','Federal University of Agriculture Makurdi'),
  ('Nasarawa','FULAFIA','Federal University of Lafia','Lafia'),
  ('FCT','NOUN','National Open University of Nigeria','Abuja'),
  ('Kaduna','ABU','Ahmadu Bello University','Zaria'),
  ('Kano','BUK','Bayero University Kano','Kano'),
  ('Katsina','FUDMA','Federal University Dutsin-Ma','Dutsin Ma'),
  ('Kebbi','FUBK','Federal University Birnin Kebbi','Birnin Kebbi'),
  ('Jigawa','FUD','Federal University Dutse','Dutse'),
  ('Sokoto','UDUS','Usmanu Danfodiyo University Sokoto','UDUSOK'),
  ('Zamfara','FUGUS','Federal University Gusau','Gusau'),
  ('Bauchi','ATBU','Abubakar Tafawa Balewa University','Bauchi'),
  ('Borno','UNIMAID','University of Maiduguri','Maiduguri'),
  ('Adamawa','MAU','Modibbo Adama University','MAUTECH'),
  ('Gombe','FUK','Federal University of Kashere','FUKASHERE'),
  ('Taraba','FUWUKARI','Federal University Wukari','Wukari'),
  ('Yobe','FUGA','Federal University Gashua','Gashua')
)
INSERT INTO membership.institution(state, initials, name, aliases, kind, registered_by)
SELECT state, initials, name, ARRAY[alias],
       CASE WHEN initials='NOUN' THEN 'open_distance' ELSE 'university' END,
       '76170925-b836-4282-945e-80afde2d28da'::uuid
FROM directory d
WHERE NOT EXISTS (SELECT FROM membership.institution i WHERE lower(i.initials)=lower(d.initials))
ON CONFLICT (lower(name)) DO NOTHING;

UPDATE membership.institution SET retired_at=now()
WHERE name='Staging Review University' AND initials='SRU' AND state='Lagos'
  AND retired_at IS NULL;
